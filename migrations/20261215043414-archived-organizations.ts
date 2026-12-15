import type { Kysely } from "kysely";

/** Lets site admins archive an organization instead of deleting it: its page is replaced by a notice while its tournaments stay linked. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema
		.alterTable("TournamentOrganization")
		.addColumn("isArchived", "integer", (col) => col.notNull().defaultTo(0))
		.execute();
}
