import { type Kysely, sql } from "kysely";

/** Supporters' own chat stickers. Ids are never reused, as `<sticker-<id>>` tokens in old messages keep pointing at them. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("ChatSticker")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("userId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("fileName", "text", (col) => col.notNull())
			.addColumn("name", "text", (col) => col.notNull())
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.addColumn("deletedAt", "integer")
			.addColumn("moderatorRemovedAt", "integer")
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("chat_sticker_user_id")
			.on("ChatSticker")
			.column("userId")
			.execute();
	});
}
