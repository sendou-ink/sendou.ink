import type { Kysely } from "kysely";

/** The site status the user picked for themselves: free to play, online or invisible. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.schema
		.alterTable("User")
		.addColumn("presenceChoice", "text", (col) =>
			col.notNull().defaultTo("ONLINE"),
		)
		.execute();
}
