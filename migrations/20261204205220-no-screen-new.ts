import type { Kysely } from "kysely";

/**
 * Avoiding Splattercolor Screen moves to a setting that takes acknowledging what it is for and
 * can't be turned off by the user. During the transition both it and `noScreen` count, after
 * which `noScreen` is dropped and this takes its name.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.alterTable("User")
			.addColumn("noScreenNew", "integer", (col) => col.notNull().defaultTo(0))
			.execute();
	});
}
