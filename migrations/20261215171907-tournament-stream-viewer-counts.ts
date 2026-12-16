import { type Kysely, sql } from "kysely";

/** Viewer count samples of running tournaments' participant and cast streams, for a future stats page. */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("TournamentStreamViewerCount")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("tournamentId", "integer", (col) =>
				col.notNull().references("Tournament.id").onDelete("cascade"),
			)
			.addColumn("userId", "integer", (col) =>
				col.references("User.id").onDelete("set null"),
			)
			.addColumn("platform", "text", (col) => col.notNull())
			.addColumn("account", "text", (col) => col.notNull())
			.addColumn("viewerCount", "integer", (col) => col.notNull())
			.addColumn("timestamp", "integer", (col) => col.notNull())
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("tournament_stream_viewer_count_tournament_id")
			.on("TournamentStreamViewerCount")
			.column("tournamentId")
			.execute();
		await trx.schema
			.createIndex("tournament_stream_viewer_count_user_id")
			.on("TournamentStreamViewerCount")
			.column("userId")
			.where("userId", "is not", null)
			.execute();
	});
}
