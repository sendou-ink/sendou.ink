/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// lists the code that compares Temporal values in a way that type checks but is wrong: `<` and sorts (throw, or go by
// the text), `===`, `includes`, `Map` keys, `Set` members and keys of `<For>` (compare which object it is,
// not the time), and the `typeof x === "number"` and `instanceof Date` checks that are never true for them, run by
// `pnpm run checks:push`

import path from "node:path";
import {
	type JsxAttribute,
	type JsxAttributes,
	type Node,
	type SourceFile,
	SyntaxKind,
} from "typescript/unstable/ast";
import {
	isArrayLiteralExpression,
	isBinaryExpression,
	isCallExpression,
	isIdentifier,
	isJsxAttribute,
	isJsxExpression,
	isNewExpression,
	isPropertyAccessExpression,
	isStringLiteral,
	isTypeOfExpression,
} from "typescript/unstable/ast/is";
import {
	API,
	type Checker,
	type Project,
	SignatureKind,
	SymbolFlags,
	type Type,
	TypeFlags,
} from "typescript/unstable/sync";

/** Another directory is only given by the test of this script. */
const ROOT_DIR = path.resolve(
	process.argv[2] ?? path.join(import.meta.dirname, ".."),
);

const COMPARE_ADVICE =
	"use the type's `compare`, e.g. `Temporal.Instant.compare(a, b)`";
const EQUALS_ADVICE = "use `a.equals(b)`";
const SORT_ADVICE =
	"sort with the type's `compare`, or by `epochMilliseconds` or the like";
const DEAD_CHECK_ADVICE = "never true, check for null or undefined";
const KEY_ADVICE = "key by `epochMilliseconds` or the text of the value";

const ORDER_OPERATORS = new Set([
	SyntaxKind.LessThanToken,
	SyntaxKind.LessThanEqualsToken,
	SyntaxKind.GreaterThanToken,
	SyntaxKind.GreaterThanEqualsToken,
]);
const EQUALITY_OPERATORS = new Set([
	SyntaxKind.EqualsEqualsEqualsToken,
	SyntaxKind.ExclamationEqualsEqualsToken,
	SyntaxKind.EqualsEqualsToken,
	SyntaxKind.ExclamationEqualsToken,
]);
/** Operands that are never a Temporal value, most `===` have one. */
const PLAIN_OPERANDS = new Set([
	SyntaxKind.StringLiteral,
	SyntaxKind.NoSubstitutionTemplateLiteral,
	SyntaxKind.TemplateExpression,
	SyntaxKind.NumericLiteral,
	SyntaxKind.PrefixUnaryExpression,
	SyntaxKind.NullKeyword,
	SyntaxKind.TrueKeyword,
	SyntaxKind.FalseKeyword,
	SyntaxKind.TypeOfExpression,
]);
const KEYED_COLLECTIONS = new Set(["Map", "Set", "WeakMap", "WeakSet"]);
const ARRAY_SORTS = new Set(["sort", "toSorted"]);
const ARRAY_SEARCHES = new Set(["includes", "indexOf", "lastIndexOf"]);
/** Remeda's functions that order by what their callbacks return. */
const REMEDA_SORTS = new Set([
	"sortBy",
	"firstBy",
	"nthBy",
	"rankBy",
	"takeFirstBy",
	"dropFirstBy",
	"sortedIndexBy",
	"sortedLastIndexBy",
]);
/** Remeda's functions that compare the items with `===` or as `Set` members. */
const REMEDA_MATCHES = new Set([
	"unique",
	"difference",
	"intersection",
	"isIncludedIn",
	"isStrictEqual",
]);

/** How the types of the nodes make a candidate wrong. */
type Rule =
	/** One of the nodes is a Temporal value. */
	| "some"
	/** All of the nodes are. */
	| "every"
	/** One of the nodes is an array of them. */
	| "items"
	/** One of the nodes is a callback returning one. */
	| "returned"
	/** The node is a collection keyed by them. */
	| "keys"
	/** The node is a Temporal value, or nothing at all, and never a number or a `Date`. */
	| "only";

interface Candidate {
	node: Node;
	operands: readonly Node[];
	rule: Rule;
	advice: string;
}

const problems = findProblems();

if (problems.length > 0) {
	console.error(
		`${problems.length} comparisons of Temporal values that don't go by the time:\n${problems.join("\n")}`,
	);
	process.exit(1);
}
console.log("temporal comparisons ok");

function findProblems() {
	const api = new API({ cwd: ROOT_DIR });
	try {
		const project = api
			.updateSnapshot({ openProjects: [path.join(ROOT_DIR, "tsconfig.json")] })
			.getProjects()[0];
		const isWrong = candidateTester(project.checker);

		return projectFiles(project).flatMap((file) => {
			const sourceFile = project.program.getSourceFile(file);
			if (!sourceFile) throw new Error(`Could not read ${file}`);

			const candidates = candidatesOf(sourceFile);
			const types = project.checker.getTypeAtLocation(
				candidates.flatMap(({ operands }) => operands),
			);
			let typesRead = 0;

			return candidates.flatMap((candidate) => {
				const operandTypes = types.slice(
					typesRead,
					typesRead + candidate.operands.length,
				);
				typesRead += candidate.operands.length;

				return isWrong(candidate.rule, operandTypes)
					? [describe(candidate, sourceFile, file)]
					: [];
			});
		});
	} finally {
		api.close();
	}
}

function projectFiles(project: Project) {
	return project.program
		.getSourceFileNames()
		.filter(
			(file) =>
				!path.relative(ROOT_DIR, file).startsWith("..") &&
				!file.includes("/node_modules/") &&
				!file.endsWith(".d.ts"),
		);
}

function candidatesOf(sourceFile: SourceFile) {
	const candidates: Candidate[] = [];
	const visit = (node: Node) => {
		const candidate = candidateOf(node);
		if (candidate) candidates.push({ node, ...candidate });
		node.forEachChild(visit);
	};
	visit(sourceFile);

	return candidates;
}

function candidateOf(node: Node): Omit<Candidate, "node"> | null {
	if (isBinaryExpression(node)) {
		const operator = node.operatorToken.kind;
		const operands = [node.left, node.right];
		if (
			EQUALITY_OPERATORS.has(operator) &&
			isTypeOfExpression(node.left) &&
			isStringLiteral(node.right) &&
			node.right.text === "number"
		) {
			return {
				operands: [node.left.expression],
				rule: "only",
				advice: DEAD_CHECK_ADVICE,
			};
		}
		if (
			operator === SyntaxKind.InstanceOfKeyword &&
			isIdentifier(node.right) &&
			node.right.text === "Date"
		) {
			return { operands: [node.left], rule: "only", advice: DEAD_CHECK_ADVICE };
		}
		if (operands.some((operand) => PLAIN_OPERANDS.has(operand.kind))) {
			return null;
		}
		if (ORDER_OPERATORS.has(operator)) {
			return { operands, rule: "some", advice: COMPARE_ADVICE };
		}
		if (EQUALITY_OPERATORS.has(operator)) {
			return { operands, rule: "every", advice: EQUALS_ADVICE };
		}
		return null;
	}

	if (isNewExpression(node)) {
		return isIdentifier(node.expression) &&
			KEYED_COLLECTIONS.has(node.expression.text)
			? { operands: [node], rule: "keys", advice: KEY_ADVICE }
			: null;
	}

	if (isJsxAttribute(node)) {
		const value =
			node.initializer && isJsxExpression(node.initializer)
				? node.initializer.expression
				: undefined;
		const rule = jsxKeyRule(node);

		return value && rule
			? { operands: [value], rule, advice: KEY_ADVICE }
			: null;
	}

	if (!isCallExpression(node)) return null;

	const callee = node.expression;
	if (isPropertyAccessExpression(callee)) {
		const object = callee.expression;
		const method = callee.name.text;
		if (ARRAY_SORTS.has(method) && node.arguments.length === 0) {
			return { operands: [object], rule: "items", advice: SORT_ADVICE };
		}
		if (ARRAY_SEARCHES.has(method)) {
			return {
				operands: [object],
				rule: "items",
				advice: "use `some` with `equals`",
			};
		}
		if (method === "groupBy" && isIdentifier(object) && object.text === "Map") {
			return { operands: [node], rule: "keys", advice: KEY_ADVICE };
		}
	}

	const name = isPropertyAccessExpression(callee)
		? callee.name.text
		: isIdentifier(callee)
			? callee.text
			: "";
	if (REMEDA_MATCHES.has(name)) {
		return { operands: [...node.arguments], rule: "items", advice: KEY_ADVICE };
	}

	const isSort = REMEDA_SORTS.has(name);
	if (!isSort && name !== "uniqueBy") return null;

	return {
		// `sortBy(rows, [(row) => row.createdAt, "desc"])`
		operands: node.arguments.flatMap((argument) =>
			isArrayLiteralExpression(argument)
				? [argument, ...argument.elements]
				: [argument],
		),
		rule: "returned",
		advice: isSort ? SORT_ADVICE : KEY_ADVICE,
	};
}

/** How the value of an attribute of `<For>` or `<Show>` makes its key a Temporal value. */
function jsxKeyRule(attribute: JsxAttribute): Rule | null {
	const isKeyed = (attribute.parent as JsxAttributes).properties.some(
		(other) => isJsxAttribute(other) && other.name.getText() === "keyed",
	);

	switch (attribute.name.getText()) {
		// `<For keyed={(row) => row.createdAt}>`
		case "keyed":
			return "returned";
		// `<For each={[week.startsAt]}>`, keyed by the items themselves
		case "each":
			return isKeyed ? null : "items";
		// `<Show when={week.startsAt} keyed>`
		case "when":
			return isKeyed ? "some" : null;
		default:
			return null;
	}
}

function candidateTester(checker: Checker) {
	const temporalTypes = temporalTypeIds(checker);
	const cache = new Map<number, boolean>();

	const isTemporal = (type: Type | undefined): boolean => {
		if (!type) return false;

		let result = cache.get(type.id);
		if (result === undefined) {
			result =
				temporalTypes.has(type.id) ||
				(type.isTypeParameter()
					? isTemporal(checker.getBaseConstraintOfType(type))
					: membersOf(type).some(isTemporal));
			cache.set(type.id, result);
		}

		return result;
	};
	const isTemporalOrNothing = (type: Type): boolean =>
		temporalTypes.has(type.id) ||
		(type.flags & (TypeFlags.Null | TypeFlags.Undefined)) !== 0 ||
		(type.isUnionType() && membersOf(type).every(isTemporalOrNothing));
	const firstArgument = (type: Type) =>
		type.isTypeReference() ? checker.getTypeArguments(type)[0] : undefined;
	const hasTemporalItems = (type: Type): boolean =>
		type.isUnionType()
			? membersOf(type).some(hasTemporalItems)
			: checker.isTupleType(type)
				? type.isTypeReference() &&
					checker.getTypeArguments(type).some(isTemporal)
				: checker.isArrayType(type) && isTemporal(firstArgument(type));
	const returnsTemporal = (type: Type) =>
		type.isObjectType() &&
		checker
			.getSignaturesOfType(type, SignatureKind.Call)
			.some((signature) =>
				isTemporal(checker.getReturnTypeOfSignature(signature)),
			);

	return (rule: Rule, operandTypes: ReadonlyArray<Type | undefined>) => {
		const types = operandTypes.filter((type) => type !== undefined);
		switch (rule) {
			case "some":
				return types.some(isTemporal);
			case "every":
				return operandTypes.every(isTemporal);
			case "items":
				return types.some(hasTemporalItems);
			case "returned":
				return types.some(returnsTemporal);
			case "keys":
				return types.some((type) => isTemporal(firstArgument(type)));
			case "only":
				return types.some(
					(type) => isTemporal(type) && isTemporalOrNothing(type),
				);
		}
	};
}

function temporalTypeIds(checker: Checker) {
	const temporal = checker.resolveName("Temporal", SymbolFlags.Namespace);
	const ids = temporal
		? checker
				.getExportsOfModule(temporal)
				.filter((symbol) => symbol.flags & SymbolFlags.Interface)
				.map((symbol) => checker.getDeclaredTypeOfSymbol(symbol).id)
		: [];
	if (ids.length === 0) {
		throw new Error("No Temporal types in the project, is its `lib` missing?");
	}

	return new Set(ids);
}

function membersOf(type: Type) {
	return type.isUnionType() || type.isIntersectionType()
		? (type.getTypes() ?? [])
		: [];
}

function describe(
	{ node, advice }: Candidate,
	sourceFile: SourceFile,
	file: string,
) {
	const start = node.getStart(sourceFile);
	const line = sourceFile.text.slice(0, start).split("\n").length;
	const code = sourceFile.text.slice(start, node.end).replace(/\s+/g, " ");

	return `${path.relative(ROOT_DIR, file)}:${line} ${code} (${advice})`;
}
