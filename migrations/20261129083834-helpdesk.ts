import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.createTable("HelpdeskPost")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("authorId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("tournamentId", "integer", (col) =>
				col.references("Tournament.id").onDelete("cascade"),
			)
			.addColumn("tournamentTeamId", "integer", (col) =>
				col.references("TournamentTeam.id").onDelete("set null"),
			)
			.addColumn("category", "text", (col) => col.notNull())
			.addColumn("fields", "text", (col) => col.notNull())
			.addColumn("message", "text")
			.addColumn("assignedUserId", "integer", (col) =>
				col.references("User.id").onDelete("set null"),
			)
			.addColumn("resolvedAt", "integer")
			.addColumn("resolvedByUserId", "integer", (col) =>
				col.references("User.id").onDelete("set null"),
			)
			.addColumn("outcome", "text")
			.addColumn("isEscalated", "integer", (col) => col.notNull().defaultTo(0))
			.addColumn("chatRoomId", "integer", (col) =>
				col.references("ChatRoom.id").onDelete("set null"),
			)
			.addColumn("internalChatRoomId", "integer", (col) =>
				col.references("ChatRoom.id").onDelete("set null"),
			)
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_author_id")
			.on("HelpdeskPost")
			.columns(["authorId", "resolvedAt"])
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_chat_room_id")
			.on("HelpdeskPost")
			.column("chatRoomId")
			.unique()
			.where(sql.ref("chatRoomId"), "is not", null)
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_internal_chat_room_id")
			.on("HelpdeskPost")
			.column("internalChatRoomId")
			.unique()
			.where(sql.ref("internalChatRoomId"), "is not", null)
			.execute();

		for (const [column, triggerName] of [
			["chatRoomId", "helpdesk_post_chat_room_id_deletes_chat_room"],
			[
				"internalChatRoomId",
				"helpdesk_post_internal_chat_room_id_deletes_chat_room",
			],
		]) {
			await sql
				.raw(
					`create trigger "${triggerName}" after delete on "HelpdeskPost"
					when old."${column}" is not null
					begin delete from "ChatRoom" where "id" = old."${column}"; end`,
				)
				.execute(trx);
		}

		// "is null" matches through the index too, so it serves the site's inbox as well
		await trx.schema
			.createIndex("helpdesk_post_tournament_id_resolved_at")
			.on("HelpdeskPost")
			.columns(["tournamentId", "resolvedAt"])
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_tournament_team_id")
			.on("HelpdeskPost")
			.column("tournamentTeamId")
			.where(sql.ref("tournamentTeamId"), "is not", null)
			.execute();

		await trx.schema
			.createTable("HelpdeskPostImage")
			.addColumn("postId", "integer", (col) =>
				col.notNull().references("HelpdeskPost.id").onDelete("cascade"),
			)
			.addColumn("imgId", "integer", (col) =>
				col
					.notNull()
					.references("UnvalidatedUserSubmittedImage.id")
					.onDelete("cascade"),
			)
			.addPrimaryKeyConstraint("helpdesk_post_image_pk", ["postId", "imgId"])
			.modifyEnd(sql`strict`)
			.execute();

		await trx.schema
			.createIndex("helpdesk_post_image_img_id")
			.on("HelpdeskPostImage")
			.column("imgId")
			.unique()
			.execute();

		await trx.schema
			.createTable("TournamentMatchToRequest")
			.addColumn("id", "integer", (col) => col.primaryKey().autoIncrement())
			.addColumn("matchId", "integer", (col) =>
				col.notNull().references("TournamentMatch.id").onDelete("cascade"),
			)
			.addColumn("tournamentTeamId", "integer", (col) =>
				col.notNull().references("TournamentTeam.id").onDelete("cascade"),
			)
			.addColumn("requestedByUserId", "integer", (col) =>
				col.notNull().references("User.id").onDelete("cascade"),
			)
			.addColumn("createdAt", "integer", (col) =>
				col.notNull().defaultTo(sql`(strftime('%s', 'now'))`),
			)
			.addColumn("clearedAt", "integer")
			.addColumn("clearedByUserId", "integer", (col) =>
				col.references("User.id").onDelete("set null"),
			)
			.modifyEnd(sql`strict`)
			.execute();

		// one open request per match
		await trx.schema
			.createIndex("tournament_match_to_request_open_match_id")
			.on("TournamentMatchToRequest")
			.column("matchId")
			.unique()
			.where(sql.ref("clearedAt"), "is", null)
			.execute();

		await trx.schema
			.createIndex("tournament_match_to_request_match_id")
			.on("TournamentMatchToRequest")
			.column("matchId")
			.execute();

		await trx.schema
			.createIndex("tournament_match_to_request_tournament_team_id")
			.on("TournamentMatchToRequest")
			.column("tournamentTeamId")
			.execute();

		for (const table of [
			"TournamentOrganization",
			"TournamentOrganizationSeries",
		]) {
			await trx.schema
				.alterTable(table)
				.addColumn("helpdeskWebhookUrl", "text")
				.execute();
		}
	});
}
