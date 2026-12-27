/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// checks that no id that can be 0 (Sploosh-o-matic, Scorch Gorge, ...) is tested by truthiness
// (`weaponId ? a : b`, `if (!stageId())`, `stageId && ...`, `<Show when={weaponId()}>`), which treats that one
// weapon or stage as missing, run by `pnpm run checks`. Goes by type: any union of number literals
// with 0 and something above 1 in it, so a new id type is covered on its own and `0 | 1` flags are not

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
	API,
	type Checker,
	SignatureKind,
	type Type,
} from "typescript/unstable/sync";
import { parseSync } from "vite";

/** Another directory is only given by the test of this script. */
const ROOT_DIR = path.resolve(
	process.argv[2] ?? path.join(import.meta.dirname, ".."),
);

type AstNode = { type: string; start: number; [key: string]: unknown };

const candidatesByFile = new Map(
	trackedFiles()
		.map((file) => [file, truthinessTests(file)] as const)
		.filter(([, candidates]) => candidates.length > 0),
);
const problems = await findProblems();

if (problems.length > 0) {
	console.error(
		`${problems.length} truthiness tests of an id that can be 0, use \`typeof id === "number"\` (or \`??\` instead of \`||\`):\n${problems.join("\n")}`,
	);
	process.exit(1);
}
console.log(
	`zero ids ok (${[...candidatesByFile.values()].flat().length} truthiness tests)`,
);

async function findProblems() {
	const api = new API({ cwd: ROOT_DIR });
	const result: string[] = [];
	try {
		const project = api
			.updateSnapshot({ openProjects: [path.join(ROOT_DIR, "tsconfig.json")] })
			.getProjects()[0];

		for (const [file, candidates] of candidatesByFile) {
			const types = project.checker.getTypeAtPosition(
				path.join(ROOT_DIR, file),
				candidates.map((candidate) => candidate.position),
			);
			for (const [i, candidate] of candidates.entries()) {
				const type = candidate.isCall
					? returnType(project.checker, types[i])
					: types[i];
				if (!isZeroableId(type)) continue;
				result.push(`${file}:${candidate.line} ${candidate.text}`);
			}
		}
	} finally {
		api.close();
	}

	return result;
}

function returnType(checker: Checker, type: Type | undefined) {
	const signature = type
		? checker.getSignaturesOfType(type, SignatureKind.Call)[0]
		: undefined;

	return signature ? checker.getReturnTypeOfSignature(signature) : undefined;
}

function isZeroableId(type: Type | undefined) {
	if (!type?.isUnionType()) return false;

	const numbers = (type.getTypes() ?? [])
		.filter((member) => member.isNumberLiteralType())
		.map((member) => Number(member.value));

	return numbers.includes(0) && numbers.some((value) => value > 1);
}

/** Every plain variable, property or call of one without arguments (an accessor) whose truthiness the code of a file branches on. */
function truthinessTests(file: string) {
	const source = fs.readFileSync(path.join(ROOT_DIR, file), "utf8");
	const result: Array<{
		position: number;
		line: number;
		text: string;
		isCall: boolean;
	}> = [];

	const add = (value: unknown, call?: AstNode) => {
		const node = value as AstNode | null;
		if (!node) return;

		if (node.type === "ParenthesizedExpression") {
			add(node.expression);
		} else if (node.type === "ChainExpression") {
			add(node.expression);
		} else if (node.type === "LogicalExpression") {
			// the left side is added when the walk gets to the expression itself
			add(node.right);
		} else if (node.type === "Identifier" || isPropertyAccess(node)) {
			const tested = call ?? node;
			result.push({
				isCall: Boolean(call),
				position: isPropertyAccess(node)
					? (node.property as AstNode).start
					: node.start,
				line: source.slice(0, tested.start).split("\n").length,
				text: source.slice(tested.start, tested.end as number),
			});
		} else if (
			node.type === "CallExpression" &&
			(node.arguments as AstNode[]).length === 0
		) {
			add(node.callee, node);
		}
	};

	walk(parseSync(file, source).program, (node) => {
		switch (node.type) {
			case "IfStatement":
			case "ConditionalExpression":
			case "WhileStatement":
			case "DoWhileStatement":
			case "ForStatement":
				add(node.test);
				break;
			case "LogicalExpression":
				if (node.operator !== "??") add(node.left);
				break;
			case "UnaryExpression":
				if (node.operator === "!") add(node.argument);
				break;
			case "JSXOpeningElement":
				if (/^(Show|Match)$/.test(String((node.name as AstNode).name))) {
					add(whenCondition(node));
				}
				break;
			case "CallExpression":
				if ((node.callee as AstNode).name === "Boolean") {
					add((node.arguments as AstNode[])[0]);
				}
				break;
		}
	});

	return result;
}

/** The condition of a `<Show when={…}>` or `<Match when={…}>`. */
function whenCondition(element: AstNode) {
	const attribute = (element.attributes as AstNode[]).find(
		({ type, name }) =>
			type === "JSXAttribute" && (name as AstNode).name === "when",
	);

	return (attribute?.value as AstNode | undefined)?.expression;
}

function isPropertyAccess(node: AstNode) {
	return node.type === "MemberExpression" && !node.computed;
}

function walk(value: unknown, visit: (node: AstNode) => void) {
	if (Array.isArray(value)) {
		for (const item of value) walk(item, visit);
		return;
	}
	if (typeof value !== "object" || value === null) return;

	if ("type" in value) visit(value as AstNode);
	for (const child of Object.values(value)) {
		if (typeof child === "object") walk(child, visit);
	}
}

function trackedFiles() {
	return execFileSync(
		"git",
		[
			"ls-files",
			"--cached",
			"--others",
			"--exclude-standard",
			"app/*.ts",
			"app/*.tsx",
		],
		{ cwd: ROOT_DIR, encoding: "utf8" },
	)
		.split("\n")
		.filter((file) => file && fs.existsSync(path.join(ROOT_DIR, file)));
}
