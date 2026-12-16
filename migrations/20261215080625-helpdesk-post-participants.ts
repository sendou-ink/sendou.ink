import { type Kysely, sql } from "kysely";

/** Users a handler added to a helpdesk post's thread besides its requester. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("HelpdeskPostParticipant")
			.addColumn("postId", "integer", (col) =>
				col.notNull().references("HelpdeskPost.id").onDelete("cascade"),
			)
			.addColumn("userId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.addPrimaryKeyConstraint("helpdesk_post_participant_pk", [
				"postId",
				"userId",
			])
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_participant_user_id")
			.on("HelpdeskPostParticipant")
			.column("userId")
			.execute();
	});
}
