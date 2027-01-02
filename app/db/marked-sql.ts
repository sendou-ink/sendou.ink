/**
 * SQL that ends with a comment saying what its value is, next to the code that recognizes it in a query's AST.
 * Repositories import it from `~/utils/kysely.server`.
 */
import {
	type Expression,
	type OperationNode,
	RawNode,
	SelectQueryNode,
	sql,
	ValueNode,
} from "kysely";

const TIMESTAMP_MARKER = " /* timestamp */";
const NOT_TIMESTAMP_MARKER = " /* not a timestamp */";
const JSON_ARRAY_OF_ROWS_MARKER = " /* json array of rows */";
const JSON_OBJECT_OF_ROW_MARKER = " /* json object of a row */";
const JSON_OBJECT_MARKER = " /* json object */";

/** A field of a JSON object by its name. */
export type JsonField = readonly [name: string, value: Expression<unknown>];

type MarkedSql =
	| { type: "timestamp" }
	| { type: "notTimestamp"; expression: OperationNode }
	| { type: "jsonArrayOfRows" | "jsonObjectOfRow"; rows: SelectQueryNode }
	| { type: "jsonObject"; fields: Array<readonly [string, OperationNode]> };

/**
 * Marks an expression over a time as one itself, for SQL the dialect can't follow (it throws for those). Only
 * for a whole value: a field of a nested object is marked inside the object.
 *
 * @example
 * asTimestamp(sql<Temporal.Instant>`coalesce("A"."startsAt", "B"."startsAt")`).as("startsAt")
 */
export function asTimestamp<T extends Temporal.Instant | null>(
	expression: Expression<T>,
) {
	return sql<T>`${expression}${sql.raw(TIMESTAMP_MARKER)}`;
}

/**
 * Marks an expression over a time as not being one itself, e.g. a length of time or a `date()`. See {@link asTimestamp}.
 */
export function notTimestamp<T>(expression: Expression<T>) {
	return sql<T>`${expression}${sql.raw(NOT_TIMESTAMP_MARKER)}`;
}

/** The fields read the rows as `agg`. */
export function jsonArrayOfRowsSql(
	rows: Expression<unknown>,
	fields: JsonField[],
) {
	return sql`(select coalesce(json_group_array(json_object(${joined(fields)})), '[]') from ${rows} as agg)${sql.raw(JSON_ARRAY_OF_ROWS_MARKER)}`;
}

/** The fields read the row as `obj`. */
export function jsonObjectOfRowSql(
	row: Expression<unknown>,
	fields: JsonField[],
) {
	return sql`(select json_object(${joined(fields)}) from ${row} as obj)${sql.raw(JSON_OBJECT_OF_ROW_MARKER)}`;
}

export function jsonObjectSql(fields: JsonField[]) {
	return sql`json_object(${joined(fields)})${sql.raw(JSON_OBJECT_MARKER)}`;
}

export function markedSqlOf({ parameters }: RawNode): MarkedSql | undefined {
	const last = parameters.at(-1);
	if (!last || !RawNode.is(last)) return undefined;

	switch (last.sqlFragments[0]) {
		case TIMESTAMP_MARKER:
			return { type: "timestamp" };
		case NOT_TIMESTAMP_MARKER:
			return { type: "notTimestamp", expression: parameters[0] };
		case JSON_ARRAY_OF_ROWS_MARKER:
			return { type: "jsonArrayOfRows", rows: selectOf(parameters[1]) };
		case JSON_OBJECT_OF_ROW_MARKER:
			return { type: "jsonObjectOfRow", rows: selectOf(parameters[1]) };
		case JSON_OBJECT_MARKER:
			return { type: "jsonObject", fields: fieldsOf(parameters[0]) };
		default:
			return undefined;
	}
}

function joined(fields: JsonField[]) {
	return sql.join(fields.flatMap(([name, value]) => [sql.lit(name), value]));
}

/** The reverse of {@link joined}. */
function fieldsOf(node: OperationNode) {
	const fields: Array<readonly [string, OperationNode]> = [];
	if (!RawNode.is(node)) return fields;

	const namesAndValues = node.parameters.filter((_, idx) => idx % 2 === 0);
	for (let i = 0; i < namesAndValues.length; i += 2) {
		fields.push([
			literalValue(namesAndValues[i]) as string,
			namesAndValues[i + 1],
		]);
	}

	return fields;
}

function literalValue(node: OperationNode): unknown {
	if (ValueNode.is(node)) return node.value;

	return RawNode.is(node) ? literalValue(node.parameters[0]) : undefined;
}

function selectOf(node: OperationNode): SelectQueryNode {
	if (!SelectQueryNode.is(node)) {
		throw new Error(`Expected the rows to be a select, got ${node.kind}`);
	}

	return node;
}
