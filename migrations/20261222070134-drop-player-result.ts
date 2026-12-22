import type { Kysely } from "kysely";

/** 5.4M rows of head-to-head records, now worked out from the played games when shown (`PlayerResults`). */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema.dropTable("PlayerResult").ifExists().execute();
}
