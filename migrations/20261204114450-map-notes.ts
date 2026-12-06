import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("MapNote")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("authorId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.addColumn("visibility", "text", (col) =>
				col.notNull().defaultTo("PRIVATE"),
			)
			.addColumn("teamId", "integer", (col) =>
				col.references("AllTeam.id").onDelete("set null"),
			)
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("map_note_author_id")
			.on("MapNote")
			.column("authorId")
			.execute();

		await trx.schema
			.createIndex("map_note_team_id")
			.on("MapNote")
			.column("teamId")
			.where(sql.ref("teamId"), "is not", null)
			.execute();

		await trx.schema
			.alterTable("User")
			.addColumn("isPublicMapNoteAdder", "integer", (col) =>
				col.notNull().defaultTo(0),
			)
			.execute();

		await trx.schema
			.createTable("MapNoteTab")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("noteId", "integer", (col) =>
				col.notNull().references("MapNote.id").onDelete("cascade"),
			)
			.addColumn("position", "integer", (col) => col.notNull())
			.addColumn("stageId", "integer", (col) => col.notNull())
			.addColumn("mode", "text", (col) => col.notNull())
			.addColumn("weapons", "text", (col) => col.notNull())
			.addColumn("title", "text")
			.addColumn("text", "text")
			.addColumn("plan", "text", (col) => col.notNull())
			.addUniqueConstraint("map_note_tab_note_id_position_unique", [
				"noteId",
				"position",
			])
			.modifyEnd(sql`strict`)
			.execute();
	});
}
