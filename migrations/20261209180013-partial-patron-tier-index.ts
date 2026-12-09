import { type Kysely, sql } from "kysely";

/**
 * Makes the patron tier index partial. Counting the NULL tier of every non-patron, the full
 * index looked worthless to the planner, so the footer's patron list scanned every user.
 * Analyzed right away so the planner has its statistics before the next `PRAGMA optimize`.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema.dropIndex("user_patron_tier").execute();
		await trx.schema
			.createIndex("user_patron_tier")
			.on("User")
			.column("patronTier")
			.where(sql.ref("patronTier"), "is not", null)
			.execute();
		await sql`analyze "user_patron_tier"`.execute(trx);
	});
}
