import type {
	DatabaseSync,
	SQLInputValue,
	SQLOutputValue,
	StatementSync,
} from "node:sqlite";
import {
	CompiledQuery,
	createQueryId,
	type DatabaseConnection,
	type Dialect,
	type Driver,
	IdentifierNode,
	type Kysely,
	type QueryCompiler,
	type QueryResult,
	RawNode,
	type RootOperationNode,
	SelectQueryNode,
	SqliteAdapter,
	SqliteIntrospector,
	SqliteQueryCompiler,
} from "kysely";
import {
	instantToSeconds,
	readInstants,
	stringifyWithSeconds,
} from "./database-time.ts";
import type { TimestampColumns, TimestampShape } from "./timestamp-columns.ts";

/** Query kinds worth caching a prepared statement for; DDL, raw SQL and `begin`/`commit` are prepared fresh. */
const CACHEABLE_QUERY_KINDS = new Set([
	"SelectQueryNode",
	"InsertQueryNode",
	"UpdateQueryNode",
	"DeleteQueryNode",
	"MergeQueryNode",
]);

/** Leading keywords of raw statements that can't change the schema; any other raw statement clears the cache. */
const SCHEMA_PRESERVING_RAW_COMMANDS = new Set([
	"begin",
	"commit",
	"rollback",
	"savepoint",
	"release",
	"select",
	"with",
	"insert",
	"update",
	"delete",
	"replace",
	"pragma",
	"analyze",
	"explain",
]);

const STATEMENT_CACHE_SIZE = 5000;

const NO_JSON_OUTPUT_NAMES: ReadonlySet<string> = new Set();
const NO_TIMESTAMP_OUTPUT_NAMES: ReadonlyMap<string, TimestampShape> =
	new Map();

export interface NodeSqliteDialectConfig {
	database: DatabaseSync;
	/** Caches prepared statements by SQL. Off by default since it assumes a stable schema, untrue while migrations run. */
	cacheStatements?: boolean;
	/**
	 * "Table.column" names parsed as JSON; other text stays verbatim so JSON-shaped user input stays a string.
	 * Origin metadata sees through aliases, views, subqueries and CTEs, so use underlying table names (`AllTeam`, not `Team`).
	 */
	jsonColumns?: ReadonlySet<string>;
	/**
	 * Output names of computed JSON result columns (`jsonArrayFrom`/`jsonObjectFrom` subqueries). SQLite reports no
	 * origin for computed expressions, so only the AST tells them from a `coalesce(...)` over user text.
	 * Called once per prepared statement.
	 */
	computedJsonColumns?: (query: RootOperationNode) => ReadonlySet<string>;
	/** Columns read as `Temporal.Instant`, found by origin like {@link jsonColumns}. An `Instant` parameter is always written as seconds. */
	timestampColumns?: TimestampColumns;
	/**
	 * Times of computed result columns by output name, as {@link computedJsonColumns}. `"unclassified"` ones are
	 * reported to {@link onUnclassifiedTimestamp} and read as they are.
	 */
	computedTimestamps?: (
		query: RootOperationNode,
	) => ReadonlyMap<string, TimestampShape | "unclassified">;
	onUnclassifiedTimestamp?: (outputName: string, sql: string) => void;
}

/**
 * Kysely dialect over `node:sqlite` instead of the `better-sqlite3` addon. Rows are read as arrays:
 * the objects `node:sqlite` builds are slower and have a `null` prototype.
 */
export class NodeSqliteDialect implements Dialect {
	readonly #config: NodeSqliteDialectConfig;

	constructor(config: NodeSqliteDialectConfig) {
		this.#config = config;
	}

	createDriver(): Driver {
		return new NodeSqliteDriver(this.#config);
	}

	createQueryCompiler(): QueryCompiler {
		return new SqliteQueryCompiler();
	}

	createAdapter(): SqliteAdapter {
		return new SqliteAdapter();
	}

	createIntrospector(db: Kysely<any>): SqliteIntrospector {
		return new SqliteIntrospector(db);
	}
}

class NodeSqliteDriver implements Driver {
	readonly #config: NodeSqliteDialectConfig;
	#connection?: NodeSqliteConnection;

	constructor(config: NodeSqliteDialectConfig) {
		this.#config = config;
	}

	async init(): Promise<void> {
		this.#connection = new NodeSqliteConnection(this.#config);
	}

	async acquireConnection(): Promise<DatabaseConnection> {
		return this.#connection!;
	}

	async beginTransaction(connection: DatabaseConnection): Promise<void> {
		await connection.executeQuery(CompiledQuery.raw("begin"));
	}

	async commitTransaction(connection: DatabaseConnection): Promise<void> {
		await connection.executeQuery(CompiledQuery.raw("commit"));
	}

	async rollbackTransaction(connection: DatabaseConnection): Promise<void> {
		await connection.executeQuery(CompiledQuery.raw("rollback"));
	}

	async savepoint(
		connection: DatabaseConnection,
		savepointName: string,
		compileQuery: QueryCompiler["compileQuery"],
	): Promise<void> {
		await connection.executeQuery(
			compileQuery(
				savepointCommand("savepoint", savepointName),
				createQueryId(),
			),
		);
	}

	async rollbackToSavepoint(
		connection: DatabaseConnection,
		savepointName: string,
		compileQuery: QueryCompiler["compileQuery"],
	): Promise<void> {
		await connection.executeQuery(
			compileQuery(
				savepointCommand("rollback to", savepointName),
				createQueryId(),
			),
		);
	}

	async releaseSavepoint(
		connection: DatabaseConnection,
		savepointName: string,
		compileQuery: QueryCompiler["compileQuery"],
	): Promise<void> {
		await connection.executeQuery(
			compileQuery(savepointCommand("release", savepointName), createQueryId()),
		);
	}

	async releaseConnection(): Promise<void> {
		// the single connection is never handed back to a pool
	}

	async destroy(): Promise<void> {
		this.#connection?.dispose();
		this.#config.database.close();
	}
}

/** Which result columns of one query hold a JSON document or a time: by column origin, and by output name for the columns that have no origin. */
interface ConvertedColumns {
	jsonByOrigin?: ReadonlySet<string>;
	jsonByOutputName: ReadonlySet<string>;
	timestampsByOrigin?: TimestampColumns;
	timestampsByOutputName: ReadonlyMap<string, TimestampShape | "unclassified">;
}

interface PreparedStatement {
	statement: StatementSync;
	/** Empty for statements that return no rows, which is how writes are detected. */
	columnNames: string[];
	/** Per result column: parse text values as JSON when building rows. */
	jsonColumnFlags: boolean[];
	/** Per result column, `null` when none has a time. */
	timestampShapes: Array<TimestampShape | undefined> | null;
	/** Kept for re-deriving the above when the column list turns out to be stale. */
	convertedColumns: ConvertedColumns;
}

class NodeSqliteConnection implements DatabaseConnection {
	readonly #config: NodeSqliteDialectConfig;
	readonly #cache = new Map<string, PreparedStatement>();

	constructor(config: NodeSqliteDialectConfig) {
		this.#config = config;
	}

	async executeQuery<R>(compiledQuery: CompiledQuery): Promise<QueryResult<R>> {
		const prepared = this.#preparedStatementFor(compiledQuery);
		const parameters = toSqlValues(compiledQuery.parameters);

		if (prepared.columnNames.length > 0) {
			return { rows: readRows<R>(prepared, parameters) };
		}

		const { changes, lastInsertRowid } = prepared.statement.run(...parameters);

		return {
			insertId: BigInt(lastInsertRowid),
			numAffectedRows: BigInt(changes),
			rows: [],
		};
	}

	async *streamQuery<R>(
		compiledQuery: CompiledQuery,
	): AsyncIterableIterator<QueryResult<R>> {
		if (!SelectQueryNode.is(compiledQuery.query)) {
			throw new Error(
				"Sqlite driver only supports streaming of select queries",
			);
		}

		// uncached: the cursor stays open across yields, sharing the statement would reset it mid-iteration
		const prepared = this.#prepare(compiledQuery);
		const parameters = toSqlValues(compiledQuery.parameters);

		for (const row of prepared.statement.iterate(...parameters)) {
			yield {
				rows: [toRow<R>(prepared, row as unknown as SQLOutputValue[])],
			};
		}
	}

	dispose() {
		this.#cache.clear();
	}

	#preparedStatementFor(compiledQuery: CompiledQuery): PreparedStatement {
		const { sql, query } = compiledQuery;

		if (
			!this.#config.cacheStatements ||
			!CACHEABLE_QUERY_KINDS.has(query.kind)
		) {
			// a schema change invalidates every column list the cache is holding
			if (query.kind !== "RawNode" || canChangeSchema(sql)) {
				this.#cache.clear();
			}

			return this.#prepare(compiledQuery);
		}

		const cached = this.#cache.get(sql);
		if (cached) {
			// re-insert so the least recently used entry stays at the front
			this.#cache.delete(sql);
			this.#cache.set(sql, cached);
			return cached;
		}

		const prepared = this.#prepare(compiledQuery);

		if (this.#cache.size >= STATEMENT_CACHE_SIZE) {
			this.#cache.delete(this.#cache.keys().next().value!);
		}
		this.#cache.set(sql, prepared);

		return prepared;
	}

	#prepare({ sql, query }: CompiledQuery): PreparedStatement {
		const statement = this.#config.database.prepare(sql);
		statement.setReturnArrays(true);

		const convertedColumns: ConvertedColumns = {
			jsonByOrigin: this.#config.jsonColumns,
			jsonByOutputName:
				this.#config.computedJsonColumns?.(query) ?? NO_JSON_OUTPUT_NAMES,
			timestampsByOrigin: this.#config.timestampColumns,
			timestampsByOutputName:
				this.#config.computedTimestamps?.(query) ?? NO_TIMESTAMP_OUTPUT_NAMES,
		};

		const columns = statement.columns();
		for (const { column, name } of columns) {
			if (
				column === null &&
				convertedColumns.timestampsByOutputName.get(name) === "unclassified"
			) {
				this.#config.onUnclassifiedTimestamp?.(name, sql);
			}
		}

		return {
			statement,
			convertedColumns,
			...columnMetadata(columns, convertedColumns),
		};
	}
}

function canChangeSchema(sql: string) {
	const firstKeyword = sql
		.trimStart()
		.split(/[\s;(]/, 1)[0]
		.toLowerCase();

	return !SCHEMA_PRESERVING_RAW_COMMANDS.has(firstKeyword);
}

function columnMetadata(
	columns: ReturnType<StatementSync["columns"]>,
	{
		jsonByOrigin,
		jsonByOutputName,
		timestampsByOrigin,
		timestampsByOutputName,
	}: ConvertedColumns,
) {
	// null origin = computed expression (jsonArrayFrom subquery, or a coalesce over user text)
	const timestampShapes = columns.map((it) => {
		if (it.column !== null) return timestampsByOrigin?.[it.table!]?.[it.column];

		const shape = timestampsByOutputName.get(it.name);
		return shape === "unclassified" ? undefined : shape;
	});

	return {
		columnNames: columns.map((it) => it.name),
		jsonColumnFlags: columns.map((it) =>
			it.column === null
				? jsonByOutputName.has(it.name)
				: Boolean(jsonByOrigin?.has(`${it.table}.${it.column}`)),
		),
		timestampShapes: timestampShapes.some(Boolean) ? timestampShapes : null,
	};
}

function toSqlValues(parameters: readonly unknown[]) {
	return parameters.map(toSqlValue) as SQLInputValue[];
}

/** An object or array is the value of a JSON column. */
function toSqlValue(parameter: unknown) {
	if (typeof parameter !== "object" || parameter === null) return parameter;
	if (parameter instanceof Temporal.Instant) return instantToSeconds(parameter);

	return Array.isArray(parameter) || isPlainObject(parameter)
		? stringifyWithSeconds(parameter)
		: parameter;
}

function readRows<R>(
	prepared: PreparedStatement,
	parameters: SQLInputValue[],
): R[] {
	const rawRows = prepared.statement.all(
		...parameters,
	) as unknown as SQLOutputValue[][];

	if (rawRows.length === 0) return [];

	// `select *` widens when a migration adds a column, leaving a cached statement with a stale column list
	if (rawRows[0].length !== prepared.columnNames.length) {
		Object.assign(
			prepared,
			columnMetadata(prepared.statement.columns(), prepared.convertedColumns),
		);
	}

	const rows = new Array<R>(rawRows.length);
	for (let i = 0; i < rawRows.length; i++) {
		rows[i] = toRow<R>(prepared, rawRows[i]);
	}

	return rows;
}

function toRow<R>(prepared: PreparedStatement, rawRow: SQLOutputValue[]): R {
	const { columnNames, jsonColumnFlags, timestampShapes } = prepared;

	const row: Record<string, unknown> = {};
	for (let i = 0; i < columnNames.length; i++) {
		const rawValue = rawRow[i];
		const value =
			jsonColumnFlags[i] && typeof rawValue === "string" && maybeJson(rawValue)
				? parseJsonValue(rawValue)
				: rawValue;
		const timestampShape = timestampShapes?.[i];

		row[columnNames[i]] = timestampShape
			? readInstants(value, timestampShape)
			: value;
	}

	return row as R;
}

function maybeJson(value: string) {
	return (
		(value.startsWith("{") && value.endsWith("}")) ||
		(value.startsWith("[") && value.endsWith("]"))
	);
}

function parseJsonValue(value: string): unknown {
	let parsed: unknown;
	try {
		parsed = JSON.parse(value);
	} catch {
		return value;
	}

	if (mayPrototypePollute(value)) {
		sanitizeParsedJson(parsed);
	}
	return parsed;
}

/** Could the raw document hold a `__proto__`/`constructor` key? `\u` escapes could spell either, so those walk too. */
function mayPrototypePollute(value: string) {
	return (
		value.includes("__proto__") ||
		value.includes("constructor") ||
		value.includes("\\u")
	);
}

/** Strips `__proto__` and `constructor.prototype` so the parsed document can not prototype-pollute downstream merges. */
function sanitizeParsedJson(value: unknown) {
	if (Array.isArray(value)) {
		for (const item of value) {
			sanitizeParsedJson(item);
		}
		return;
	}

	if (!isPlainObject(value)) return;

	for (const key of Object.keys(value)) {
		if (key === "__proto__") {
			delete value[key];
			continue;
		}

		const child = value[key];
		if (
			key === "constructor" &&
			isPlainObject(child) &&
			Object.hasOwn(child, "prototype")
		) {
			delete child.prototype;
		}

		sanitizeParsedJson(child);
	}
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null) return false;

	const proto = Object.getPrototypeOf(value);
	return proto === null || proto === Object.prototype;
}

function savepointCommand(command: string, savepointName: string) {
	return RawNode.createWithChildren([
		RawNode.createWithSql(`${command} `),
		IdentifierNode.create(savepointName),
	]);
}
