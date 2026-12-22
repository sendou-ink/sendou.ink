import type { Kysely } from "kysely";

/** 1.6M rows of win/loss counts per map, now worked out from the played games when shown (`MapResults`). */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema.dropTable("MapResult").ifExists().execute();
}
