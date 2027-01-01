/**
 * Finds the times among a select's computed result columns, which SQLite reports no source column for: `min()`,
 * `coalesce()` and the JSON documents of `jsonArrayFrom`, `jsonObjectFrom` and `jsonBuildObject`. Works on the query's
 * AST, following aliases, derived tables and CTEs back to `TIMESTAMP_COLUMNS`.
 */
import {
	AggregateFunctionNode,
	AliasNode,
	AndNode,
	BinaryOperationNode,
	CaseNode,
	ColumnNode,
	FunctionNode,
	IdentifierNode,
	type OperationNode,
	OperatorNode,
	OrNode,
	ParensNode,
	RawNode,
	ReferenceNode,
	type RootOperationNode,
	SelectAllNode,
	SelectQueryNode,
	TableNode,
	UnaryOperationNode,
	ValueNode,
} from "kysely";
import { isDeepEqual } from "~/utils/deep-equal";
import { selectionOutputName } from "./json-selections";
import type { TimestampColumns, TimestampShape } from "./timestamp-columns";

/** SQL comments that `asTimestamp` and `notTimestamp` of `~/utils/kysely.server` put after an expression. */
export const TIMESTAMP_MARKER = " /* timestamp */";
export const NOT_TIMESTAMP_MARKER = " /* not a timestamp */";

/** Made from a time in a way that doesn't tell whether it still is one, e.g. arithmetic or raw SQL. */
const UNCLASSIFIED = "unclassified";
const NOT_A_TIME = "not-a-time";
/** `null` or a placeholder of `precompileSelect`: takes the kind of what it is combined with. */
const UNKNOWN_VALUE = "unknown-value";

type Classification =
	| TimestampShape
	| typeof UNCLASSIFIED
	| typeof NOT_A_TIME
	| typeof UNKNOWN_VALUE;

type Columns = ReadonlyMap<string, Classification>;

/** What the names in a select refer to. The outermost scope has the tables of the database. */
interface Scope {
	parent: Scope | null;
	/** What can be selected from, by name: CTEs, and tables that have times. */
	tables: Map<string, Columns>;
	/** What is being selected from, by the name its columns are qualified with. */
	sources: Map<string, Columns>;
}

const NO_COLUMNS: Columns = new Map();

const AGGREGATES_KEEPING_KIND = new Set(["min", "max"]);
const FUNCTIONS_KEEPING_KIND = new Set(["coalesce", "ifnull", "min", "max"]);

/** Binary operators with a value as their result, all others compare. */
const VALUE_OPERATORS = new Set("+ - * / % ^ & | # << >> || -> ->>".split(" "));

const NULL_SQL = /^\s*null\s*$/i;
/** `json(` and plain parentheses around one expression */
const WRAPPER_START = /^\s*(json)?\s*\(?\s*$/i;
const WRAPPER_END = /^\s*\)?\s*$/;
const JSON_ARRAY_FROM_START =
	/^\(select coalesce\(json_group_array\(json_object\($/;
const JSON_OBJECT_FROM_START = /^\(select json_object\($/;
const JSON_BUILD_OBJECT_START = /^json_object\($/;
const COLUMN_IN_SQL = /"(\w+)"(?:\."(\w+)")?/g;

type ComputedTimestamps = ReadonlyMap<
	string,
	TimestampShape | typeof UNCLASSIFIED
>;

/** Makes the function that gives the output names of a query's computed result columns that are, contain or might be a time. */
export function computedTimestampsFinder(timestampColumns: TimestampColumns) {
	const database = databaseScope(timestampColumns);

	return (query: RootOperationNode): ComputedTimestamps => {
		const result = new Map<string, TimestampShape | typeof UNCLASSIFIED>();
		if (!SelectQueryNode.is(query)) return result;

		for (const [name, kind] of outputColumns(query, database)) {
			if (kind === UNCLASSIFIED || isShape(kind)) result.set(name, kind);
		}

		return result;
	};
}

function databaseScope(timestampColumns: TimestampColumns): Scope {
	return {
		parent: null,
		tables: new Map(
			Object.entries(timestampColumns).map(([table, columns]) => [
				table,
				new Map(Object.entries(columns)),
			]),
		),
		sources: new Map(),
	};
}

function outputColumns(select: SelectQueryNode, parent: Scope): Columns {
	const scope = scopeOf(select, parent);
	const columns = new Map<string, Classification>();

	for (const { selection } of select.selections ?? []) {
		for (const [name, kind] of selectedColumns(selection, scope)) {
			columns.set(name, kind);
		}
	}

	for (const { expression } of select.setOperations ?? []) {
		const branch = ParensNode.is(expression) ? expression.node : expression;
		if (!SelectQueryNode.is(branch)) continue;

		for (const [name, kind] of outputColumns(branch, scope)) {
			columns.set(name, combined([columns.get(name) ?? UNKNOWN_VALUE, kind]));
		}
	}

	return columns;
}

function selectedColumns(
	selection: OperationNode,
	scope: Scope,
): Iterable<readonly [string, Classification]> {
	if (SelectAllNode.is(selection)) {
		return [...scope.sources.values()].flatMap((columns) => [...columns]);
	}
	if (ReferenceNode.is(selection) && SelectAllNode.is(selection.column)) {
		const table = selection.table?.table.identifier.name;
		return (table && scope.sources.get(table)) || [];
	}

	const name = selectionOutputName(selection);

	return name ? [[name, classify(selection, scope)]] : [];
}

function scopeOf(select: SelectQueryNode, parent: Scope): Scope {
	const scope: Scope = { parent, tables: new Map(), sources: new Map() };

	for (const { name, expression } of select.with?.expressions ?? []) {
		scope.tables.set(
			name.table.table.identifier.name,
			SelectQueryNode.is(expression)
				? outputColumns(expression, scope)
				: NO_COLUMNS,
		);
	}

	const sources = [
		...(select.from?.froms ?? []),
		...(select.joins ?? []).map((join) => join.table),
	];
	for (const source of sources) {
		if (TableNode.is(source)) {
			scope.sources.set(
				source.table.identifier.name,
				columnsOfSource(source, scope),
			);
		} else if (AliasNode.is(source) && IdentifierNode.is(source.alias)) {
			scope.sources.set(source.alias.name, columnsOfSource(source.node, scope));
		}
	}

	return scope;
}

function columnsOfSource(source: OperationNode, scope: Scope): Columns {
	if (TableNode.is(source)) {
		return find(scope, "tables", source.table.identifier.name) ?? NO_COLUMNS;
	}

	return SelectQueryNode.is(source) ? outputColumns(source, scope) : NO_COLUMNS;
}

function classify(node: OperationNode, scope: Scope): Classification {
	if (AliasNode.is(node) || ParensNode.is(node)) {
		return classify(node.node, scope);
	}
	if (ColumnNode.is(node)) {
		return classifyColumn({ column: node.column.name, scope });
	}
	if (ReferenceNode.is(node) && ColumnNode.is(node.column)) {
		return classifyColumn({
			table: node.table?.table.identifier.name,
			column: node.column.column.name,
			scope,
		});
	}
	if (ValueNode.is(node)) return classifyValue(node.value);
	if (SelectQueryNode.is(node)) {
		return combined([...outputColumns(node, scope).values()]);
	}
	if (CaseNode.is(node)) {
		return combined(
			[...(node.when ?? []).map((when) => when.result), node.else]
				.filter((result) => result !== undefined)
				.map((result) => classify(result, scope)),
		);
	}
	if (AggregateFunctionNode.is(node)) {
		if (node.func === "count") return NOT_A_TIME;
		if (node.func === "json_group_array" && node.aggregated.length === 1) {
			return itemsOf(classify(node.aggregated[0], scope));
		}
		if (AGGREGATES_KEEPING_KIND.has(node.func)) {
			return combined(node.aggregated.map((it) => classify(it, scope)));
		}
	}
	if (FunctionNode.is(node) && FUNCTIONS_KEEPING_KIND.has(node.func)) {
		return combined(node.arguments.map((it) => classify(it, scope)));
	}
	if (isCondition(node)) return NOT_A_TIME;
	if (RawNode.is(node)) return classifyRaw(node, scope);

	return mentionsTime(node, scope) ? UNCLASSIFIED : NOT_A_TIME;
}

function classifyRaw(node: RawNode, scope: Scope): Classification {
	const { sqlFragments, parameters } = node;
	const start = sqlFragments[0];
	const end = sqlFragments[sqlFragments.length - 1];

	const marker = parameters.at(-1);
	if (marker && RawNode.is(marker)) {
		if (marker.sqlFragments[0] === TIMESTAMP_MARKER) return true;
		if (marker.sqlFragments[0] === NOT_TIMESTAMP_MARKER) return NOT_A_TIME;
	}

	if (parameters.length === 0 && NULL_SQL.test(start)) return UNKNOWN_VALUE;
	if (JSON_BUILD_OBJECT_START.test(start) && parameters.length === 1) {
		return objectOf(builtObjectFields(parameters[0], scope));
	}
	const rowSelect = parameters[1];
	if (rowSelect && SelectQueryNode.is(rowSelect)) {
		const row = () => objectOf(outputColumns(rowSelect, scope));

		if (JSON_ARRAY_FROM_START.test(start)) return itemsOf(row());
		if (JSON_OBJECT_FROM_START.test(start)) return row();
	}
	if (
		parameters.length === 1 &&
		WRAPPER_START.test(start) &&
		WRAPPER_END.test(end)
	) {
		return classify(parameters[0], scope);
	}

	return mentionsTime(node, scope) ? UNCLASSIFIED : NOT_A_TIME;
}

/** The fields of a `jsonBuildObject` from its `sql.join` of alternating keys and values. */
function builtObjectFields(joined: OperationNode, scope: Scope): Columns {
	const fields = new Map<string, Classification>();
	if (!RawNode.is(joined)) return fields;

	const keysAndValues = joined.parameters.filter((_, idx) => idx % 2 === 0);
	for (let i = 0; i < keysAndValues.length; i += 2) {
		const key = literalValue(keysAndValues[i]);
		if (typeof key === "string") {
			fields.set(key, classify(keysAndValues[i + 1], scope));
		}
	}

	return fields;
}

function literalValue(node: OperationNode): unknown {
	if (ValueNode.is(node)) return node.value;

	return RawNode.is(node) && node.parameters.length === 1
		? literalValue(node.parameters[0])
		: undefined;
}

function classifyColumn({
	table,
	column,
	scope,
}: {
	table?: string;
	column: string;
	scope: Scope;
}): Classification {
	if (table) {
		const columns =
			find(scope, "sources", table) ?? find(scope, "tables", table);
		return columns?.get(column) ?? NOT_A_TIME;
	}

	for (const columns of scope.sources.values()) {
		const kind = columns.get(column);
		if (kind) return kind;
	}

	// from an outer select, or a column of these sources that only shares its name with a time of an outer one
	for (let outer = scope.parent; outer; outer = outer.parent) {
		for (const columns of outer.sources.values()) {
			if (isTime(columns.get(column))) return UNCLASSIFIED;
		}
	}

	return NOT_A_TIME;
}

function classifyValue(value: unknown): Classification {
	if (value instanceof Temporal.Instant) return true;

	return typeof value === "object" ? UNKNOWN_VALUE : NOT_A_TIME;
}

function isCondition(node: OperationNode) {
	if (AndNode.is(node) || OrNode.is(node) || UnaryOperationNode.is(node)) {
		return true;
	}

	return (
		BinaryOperationNode.is(node) &&
		OperatorNode.is(node.operator) &&
		!VALUE_OPERATORS.has(node.operator.operator)
	);
}

function combined(kinds: Classification[]): Classification {
	const known = kinds.filter((kind) => kind !== UNKNOWN_VALUE);
	if (known.length === 0) return UNKNOWN_VALUE;

	return known.every((kind) => isDeepEqual(kind, known[0]))
		? known[0]
		: UNCLASSIFIED;
}

function itemsOf(kind: Classification): Classification {
	return isShape(kind) ? [kind] : kind;
}

function objectOf(fields: Columns): Classification {
	const shape: Record<string, TimestampShape> = {};
	for (const [name, kind] of fields) {
		if (kind === UNCLASSIFIED) return UNCLASSIFIED;
		if (isShape(kind)) shape[name] = kind;
	}

	return Object.keys(shape).length > 0 ? shape : NOT_A_TIME;
}

/** Whether the expression's value may come from a time. What a subquery only filters or sorts by doesn't count. */
function mentionsTime(node: OperationNode, scope: Scope): boolean {
	const kinds: Classification[] = [];
	const texts: string[] = [];
	collectMentions(node, scope, { kinds, texts });

	return kinds.some(
		(kind) =>
			kind === UNCLASSIFIED ||
			kind === true ||
			// a JSON column is mostly read for its other fields
			(isShape(kind) &&
				timeFieldNames(kind).some((field) =>
					texts.some((text) => text.includes(field)),
				)),
	);
}

function collectMentions(
	node: OperationNode,
	scope: Scope,
	mentions: { kinds: Classification[]; texts: string[] },
) {
	if (SelectQueryNode.is(node)) {
		mentions.kinds.push(...outputColumns(node, scope).values());
		return;
	}
	if (
		(ReferenceNode.is(node) || ColumnNode.is(node)) &&
		(ColumnNode.is(node) || ColumnNode.is(node.column))
	) {
		mentions.kinds.push(classify(node, scope));
		return;
	}
	if (AggregateFunctionNode.is(node)) {
		// not what a window or filter goes by
		for (const argument of node.aggregated) {
			collectMentions(argument, scope, mentions);
		}
		return;
	}
	if (ValueNode.is(node)) {
		mentions.kinds.push(classifyValue(node.value));
		if (typeof node.value === "string") mentions.texts.push(node.value);
		return;
	}
	if (RawNode.is(node)) {
		for (const text of node.sqlFragments) {
			mentions.texts.push(text);
			mentions.kinds.push(...columnsInSql(text, scope));
		}
	}

	for (const child of Object.values(node).flat()) {
		if (isNode(child)) collectMentions(child, scope, mentions);
	}
}

/** Raw SQL can have selects of its own, whose tables aren't in the scope: a name of theirs counts when any table has a time by it. */
function columnsInSql(text: string, scope: Scope): Classification[] {
	return [...text.matchAll(COLUMN_IN_SQL)].map(([, first, second]) => {
		const [table, column] = second ? [first, second] : [undefined, first];

		const isInScope = table
			? (find(scope, "sources", table) ?? find(scope, "tables", table))
			: [...scope.sources.values()].some((columns) => columns.has(column));
		if (isInScope) return classifyColumn({ table, column, scope });

		return isTimeOfAnyTable(column, scope) ? UNCLASSIFIED : NOT_A_TIME;
	});
}

function isTimeOfAnyTable(column: string, scope: Scope): boolean {
	return (
		[...scope.tables.values()].some(
			(columns) => columns.get(column) === true,
		) ||
		(scope.parent !== null && isTimeOfAnyTable(column, scope.parent))
	);
}

function find(
	scope: Scope,
	kind: "sources" | "tables",
	name: string,
): Columns | undefined {
	return (
		scope[kind].get(name) ??
		(scope.parent ? find(scope.parent, kind, name) : undefined)
	);
}

function timeFieldNames(shape: TimestampShape): string[] {
	if (shape === true) return [];

	return Object.entries(shape).flatMap(([field, inner]) =>
		inner === true ? [field] : timeFieldNames(inner),
	);
}

function isTime(kind: Classification | undefined) {
	return kind !== undefined && (kind === UNCLASSIFIED || isShape(kind));
}

function isShape(kind: Classification): kind is TimestampShape {
	return typeof kind !== "string";
}

function isNode(value: unknown): value is OperationNode {
	return typeof value === "object" && value !== null && "kind" in value;
}
