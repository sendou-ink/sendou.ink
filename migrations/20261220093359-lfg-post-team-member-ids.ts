import type { Kysely } from "kysely";

/** The team members a team LFG post shows, as a JSON array of user ids. `null` shows the whole team. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema
		.alterTable("LFGPost")
		.addColumn("teamMemberIds", "text")
		.execute();
}
