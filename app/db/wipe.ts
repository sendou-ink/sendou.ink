import { type CompiledQuery, sql } from "kysely";
import { db } from "~/db/sql";

let tablesWithRowsQuery: CompiledQuery<{ name: string }> | undefined;

/**
 * Deletes every row of every table, leaving the schema and migration bookkeeping in place.
 * @internal
 */
export async function deleteAllRows() {
	// the schema doesn't change while the process runs and looking the tables up costs more than the deletes
	tablesWithRowsQuery ??= compileTablesWithRowsQuery(
		await deletableTableNames(),
	);
	const { rows: tables } = await db.executeQuery(tablesWithRowsQuery);

	await sql`PRAGMA foreign_keys = OFF`.execute(db);
	for (const table of tables) {
		await sql`DELETE FROM ${sql.table(table.name)}`.execute(db);
	}
	// AUTOINCREMENT tables would otherwise keep counting up from the ids of the deleted rows
	await sql`DELETE FROM sqlite_sequence`.execute(db);
	await sql`PRAGMA foreign_keys = ON`.execute(db);
}

/** One query instead of a delete per table: a test leaves rows in a handful of them. */
function compileTablesWithRowsQuery(tableNames: string[]) {
	return sql<{ name: string }>`${sql.join(
		tableNames.map(
			(tableName) =>
				sql`SELECT ${sql.lit(tableName)} AS name WHERE EXISTS (SELECT 1 FROM ${sql.table(tableName)})`,
		),
		sql` UNION ALL `,
	)}`.compile(db);
}

async function deletableTableNames() {
	// virtual tables and their shadow tables (e.g. UserSearch_data) can't be deleted from; the User triggers keep the fts index in sync
	const { rows: tables } = await sql<{ name: string }>`
		SELECT name FROM sqlite_master
		WHERE type='table'
		AND name NOT LIKE 'sqlite_%'
		AND name NOT LIKE 'kysely_migration%'
		AND sql NOT LIKE 'CREATE VIRTUAL TABLE%'
		AND NOT EXISTS (
			SELECT 1 FROM sqlite_master AS vt
			WHERE vt.sql LIKE 'CREATE VIRTUAL TABLE%'
			AND sqlite_master.name LIKE vt.name || '_%'
		)
	`.execute(db);

	return tables.map((table) => table.name);
}
