import { type Kysely, sql } from "kysely";

/** Who joined SendouQ and when, kept after the group is gone (an unmatched group's rows are deleted when it leaves) */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("SendouQActivity")
			.addColumn("userId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("sendouq_activity_created_at")
			.on("SendouQActivity")
			.column("createdAt")
			.execute();
	});
}
