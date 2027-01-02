/**
 * Finds what a select's computed result columns are, which SQLite reports no source column for: whether the value is a
 * JSON document, and where its times are. Works on the query's AST, following aliases, derived tables and CTEs back to
 * `JSON_COLUMNS` and `TIMESTAMP_COLUMNS`.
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
import { JSON_COLUMNS } from "./json-columns";
import { markedSqlOf } from "./marked-sql";
import {
	TIMESTAMP_COLUMNS,
	type TimestampColumns,
	type TimestampShape,
} from "./timestamp-columns";

/** Made from a time in a way that doesn't tell whether it still is one, e.g. arithmetic or raw SQL. */
const UNCLASSIFIED = "unclassified";
const NOT_A_TIME = "not-a-time";
/** `null` or a placeholder of `precompileSelect`: takes the kind of what it is combined with. */
const UNKNOWN_VALUE = "unknown-value";

type TimeKind =
	| TimestampShape
	| typeof UNCLASSIFIED
	| typeof NOT_A_TIME
	| typeof UNKNOWN_VALUE;

interface ValueKind {
	isJson: boolean;
	time: TimeKind;
}

type Columns = ReadonlyMap<string, ValueKind>;

/** What the names in a select refer to. The outermost scope has the tables of the database. */
interface Scope {
	parent: Scope | null;
	/** What can be selected from, by name: CTEs, and tables that have times or JSON. */
	tables: Map<string, Columns>;
	/** What is being selected from, by the name its columns are qualified with. */
	sources: Map<string, Columns>;
}

const NO_COLUMNS: Columns = new Map();
const PLAIN_VALUE: ValueKind = { isJson: false, time: NOT_A_TIME };

/** Aggregates and functions whose result is one of their arguments. */
const FUNCTIONS_KEEPING_KIND = new Set(["coalesce", "ifnull", "min", "max"]);

/** Binary operators with a value as their result, all others compare. */
const VALUE_OPERATORS = new Set("+ - * / % ^ & | # << >> || -> ->>".split(" "));

const NULL_SQL = /^\s*null\s*$/i;
/** `json(` and plain parentheses around one expression */
const WRAPPER_START = /^\s*(json)?\s*\(?\s*$/i;
const WRAPPER_END = /^\s*\)?\s*$/;
/** Handwritten `json*(` calls (e.g. `json_set`) and subqueries selecting one. */
const JSON_SQL_START = /^\s*(\(select\s+(coalesce\()?)?json(_\w+)?\s*\(/i;
const COLUMN_IN_SQL = /"(\w+)"(?:\."(\w+)")?/g;

const DATABASE = databaseScope({
	jsonColumns: JSON_COLUMNS,
	timestampColumns: TIMESTAMP_COLUMNS,
});

export interface ComputedColumn {
	isJson: boolean;
	/** `undefined` when the value has no time. */
	time: TimestampShape | typeof UNCLASSIFIED | undefined;
}

/** The query's computed result columns that are JSON or are, contain or might be a time, by output name. */
export function computedColumns(
	query: RootOperationNode,
	database = DATABASE,
): ReadonlyMap<string, ComputedColumn> {
	const result = new Map<string, ComputedColumn>();
	// `returning` selections keep the source of the column they write to
	if (!SelectQueryNode.is(query)) return result;

	for (const [name, { isJson, time }] of outputColumns(query, database)) {
		if (isJson || isTime(time)) {
			result.set(name, { isJson, time: isTime(time) ? time : undefined });
		}
	}

	return result;
}

/** Output names of a select whose value is a JSON document, which needs a `json()` to be nested in another one. */
export function jsonOutputNames(select: SelectQueryNode): ReadonlySet<string> {
	const names = new Set<string>();
	for (const [name, { isJson }] of outputColumns(select, DATABASE)) {
		if (isJson) names.add(name);
	}

	return names;
}

export function isJsonExpression(node: OperationNode): boolean {
	return classify(node, DATABASE).isJson;
}

/** Output name a selection comes back under, or `undefined` for selections that have none (`selectAll()`). */
export function selectionOutputName(
	selection: OperationNode,
): string | undefined {
	if (ReferenceNode.is(selection) && ColumnNode.is(selection.column)) {
		return selection.column.column.name;
	}
	if (ColumnNode.is(selection)) {
		return selection.column.name;
	}
	if (AliasNode.is(selection) && IdentifierNode.is(selection.alias)) {
		return selection.alias.name;
	}

	return undefined;
}

/** @internal */
export function databaseScope({
	jsonColumns,
	timestampColumns,
}: {
	jsonColumns: ReadonlySet<string>;
	timestampColumns: TimestampColumns;
}): Scope {
	const tables = new Map<string, Map<string, ValueKind>>();
	const setColumn = (table: string, column: string, kind: ValueKind) => {
		const columns = tables.get(table) ?? new Map<string, ValueKind>();
		tables.set(table, columns.set(column, kind));
	};

	for (const [table, columns] of Object.entries(timestampColumns)) {
		for (const [column, shape] of Object.entries(columns)) {
			setColumn(table, column, {
				isJson: jsonColumns.has(`${table}.${column}`),
				time: shape,
			});
		}
	}
	for (const name of jsonColumns) {
		const [table, column] = name.split(".");
		if (!tables.get(table)?.has(column)) {
			setColumn(table, column, { isJson: true, time: NOT_A_TIME });
		}
	}

	return { parent: null, tables, sources: new Map() };
}

function outputColumns(select: SelectQueryNode, parent: Scope): Columns {
	const scope = scopeOf(select, parent);
	const columns = new Map<string, ValueKind>();

	for (const { selection } of select.selections ?? []) {
		for (const [name, kind] of selectedColumns(selection, scope)) {
			columns.set(name, kind);
		}
	}

	for (const { expression } of select.setOperations ?? []) {
		const branch = ParensNode.is(expression) ? expression.node : expression;
		if (!SelectQueryNode.is(branch)) continue;

		for (const [name, kind] of outputColumns(branch, scope)) {
			const previous = columns.get(name);
			columns.set(name, previous ? combined([previous, kind]) : kind);
		}
	}

	return columns;
}

function selectedColumns(
	selection: OperationNode,
	scope: Scope,
): Iterable<readonly [string, ValueKind]> {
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

function classify(node: OperationNode, scope: Scope): ValueKind {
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
	if (ValueNode.is(node)) {
		return { isJson: false, time: timeOfValue(node.value) };
	}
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
		return classifyCall(node, node.aggregated, scope);
	}
	if (FunctionNode.is(node)) return classifyCall(node, node.arguments, scope);
	if (RawNode.is(node)) return classifyRaw(node, scope);
	if (isCondition(node)) return PLAIN_VALUE;

	return { isJson: false, time: timeOfUnfollowed(node, scope) };
}

function classifyCall(
	node: AggregateFunctionNode | FunctionNode,
	args: readonly OperationNode[],
	scope: Scope,
): ValueKind {
	if (node.func === "count") return PLAIN_VALUE;
	if (FUNCTIONS_KEEPING_KIND.has(node.func)) {
		return combined(args.map((it) => classify(it, scope)));
	}
	if (node.func === "json_group_array" && args.length === 1) {
		return { isJson: true, time: itemsOf(classify(args[0], scope).time) };
	}

	return {
		isJson: node.func.startsWith("json"),
		time: timeOfUnfollowed(node, scope),
	};
}

function classifyRaw(node: RawNode, scope: Scope): ValueKind {
	const marked = markedSqlOf(node);
	switch (marked?.type) {
		case "timestamp":
			return { isJson: false, time: true };
		case "notTimestamp":
			return {
				isJson: classify(marked.expression, scope).isJson,
				time: NOT_A_TIME,
			};
		case "jsonArrayOfRows":
			return {
				isJson: true,
				time: itemsOf(timesOfObject(outputColumns(marked.rows, scope))),
			};
		case "jsonObjectOfRow":
			return {
				isJson: true,
				time: timesOfObject(outputColumns(marked.rows, scope)),
			};
		case "jsonObject":
			return {
				isJson: true,
				time: timesOfObject(
					marked.fields.map(([name, value]) => [name, classify(value, scope)]),
				),
			};
	}

	const { sqlFragments, parameters } = node;
	const start = sqlFragments[0];
	const isJson = JSON_SQL_START.test(start);

	if (parameters.length === 0 && NULL_SQL.test(start)) {
		return { isJson, time: UNKNOWN_VALUE };
	}
	if (
		parameters.length === 1 &&
		WRAPPER_START.test(start) &&
		WRAPPER_END.test(sqlFragments[1])
	) {
		const wrapped = classify(parameters[0], scope);
		return { isJson: isJson || wrapped.isJson, time: wrapped.time };
	}

	return { isJson, time: timeOfUnfollowed(node, scope) };
}

function classifyColumn({
	table,
	column,
	scope,
}: {
	table?: string;
	column: string;
	scope: Scope;
}): ValueKind {
	if (table) {
		const columns =
			find(scope, "sources", table) ?? find(scope, "tables", table);
		return columns?.get(column) ?? PLAIN_VALUE;
	}

	for (const columns of scope.sources.values()) {
		const kind = columns.get(column);
		if (kind) return kind;
	}

	// from an outer select, or a column of these sources that only shares its name with a time of an outer one
	for (let outer = scope.parent; outer; outer = outer.parent) {
		for (const columns of outer.sources.values()) {
			const kind = columns.get(column);
			if (kind && isTime(kind.time)) {
				return { isJson: false, time: UNCLASSIFIED };
			}
		}
	}

	return PLAIN_VALUE;
}

function timeOfValue(value: unknown): TimeKind {
	if (value instanceof Temporal.Instant) return true;

	return typeof value === "object" ? UNKNOWN_VALUE : NOT_A_TIME;
}

/** Any branch can contribute the JSON, but all have to agree on the times. */
function combined(kinds: ValueKind[]): ValueKind {
	return {
		isJson: kinds.some((kind) => kind.isJson),
		time: combinedTime(kinds.map((kind) => kind.time)),
	};
}

function combinedTime(times: TimeKind[]): TimeKind {
	const known = times.filter((time) => time !== UNKNOWN_VALUE);
	if (known.length === 0) return UNKNOWN_VALUE;

	return known.every((time) => isDeepEqual(time, known[0]))
		? known[0]
		: UNCLASSIFIED;
}

function itemsOf(time: TimeKind): TimeKind {
	return isShape(time) ? [time] : time;
}

function timesOfObject(
	fields: Iterable<readonly [string, ValueKind]>,
): TimeKind {
	const shape: Record<string, TimestampShape> = {};
	for (const [name, { time }] of fields) {
		if (time === UNCLASSIFIED) return UNCLASSIFIED;
		if (isShape(time)) shape[name] = time;
	}

	return Object.keys(shape).length > 0 ? shape : NOT_A_TIME;
}

function timeOfUnfollowed(node: OperationNode, scope: Scope): TimeKind {
	return mentionsTime(node, scope) ? UNCLASSIFIED : NOT_A_TIME;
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

/** Whether the expression's value may come from a time. What a subquery only filters or sorts by doesn't count. */
function mentionsTime(node: OperationNode, scope: Scope): boolean {
	const times: TimeKind[] = [];
	const texts: string[] = [];
	collectMentions(node, scope, { times, texts });

	return times.some(
		(time) =>
			time === UNCLASSIFIED ||
			time === true ||
			// a JSON column is mostly read for its other fields
			(isShape(time) &&
				timeFieldNames(time).some((field) =>
					texts.some((text) => text.includes(field)),
				)),
	);
}

function collectMentions(
	node: OperationNode,
	scope: Scope,
	mentions: { times: TimeKind[]; texts: string[] },
) {
	if (SelectQueryNode.is(node)) {
		for (const { time } of outputColumns(node, scope).values()) {
			mentions.times.push(time);
		}
		return;
	}
	if (
		(ReferenceNode.is(node) || ColumnNode.is(node)) &&
		(ColumnNode.is(node) || ColumnNode.is(node.column))
	) {
		mentions.times.push(classify(node, scope).time);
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
		mentions.times.push(timeOfValue(node.value));
		if (typeof node.value === "string") mentions.texts.push(node.value);
		return;
	}
	if (RawNode.is(node)) {
		for (const text of node.sqlFragments) {
			mentions.texts.push(text);
			mentions.times.push(...timesInSql(text, scope));
		}
	}

	for (const child of Object.values(node).flat()) {
		if (isNode(child)) collectMentions(child, scope, mentions);
	}
}

/** Raw SQL can have selects of its own, whose tables aren't in the scope: a name of theirs counts when any table has a time by it. */
function timesInSql(text: string, scope: Scope): TimeKind[] {
	return [...text.matchAll(COLUMN_IN_SQL)].map(([, first, second]) => {
		const [table, column] = second ? [first, second] : [undefined, first];

		const isInScope = table
			? (find(scope, "sources", table) ?? find(scope, "tables", table))
			: [...scope.sources.values()].some((columns) => columns.has(column));
		if (isInScope) return classifyColumn({ table, column, scope }).time;

		return isTimeOfAnyTable(column, scope) ? UNCLASSIFIED : NOT_A_TIME;
	});
}

function isTimeOfAnyTable(column: string, scope: Scope): boolean {
	return (
		[...scope.tables.values()].some(
			(columns) => columns.get(column)?.time === true,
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

function isTime(time: TimeKind): time is TimestampShape | typeof UNCLASSIFIED {
	return time === UNCLASSIFIED || isShape(time);
}

function isShape(time: TimeKind): time is TimestampShape {
	return typeof time !== "string";
}

function isNode(value: unknown): value is OperationNode {
	return typeof value === "object" && value !== null && "kind" in value;
}
