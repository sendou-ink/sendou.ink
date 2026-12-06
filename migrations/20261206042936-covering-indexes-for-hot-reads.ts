import { type Kysely, sql } from "kysely";

/**
 * Covering indexes for reads on hot paths, most replacing a narrower index on the same leading
 * columns so writes maintain no extra index:
 *
 * - the chat room list every logged in request resolves: a user's tournament teams and the open
 *   team and match rooms of those teams. Only teams and matches with a chat room are in the new
 *   indexes, so the probes for a veteran's hundreds of old teams end in the index
 * - the tournament data read again on every bracket change: members' roles and seeding skills
 * - the team counts of the calendar and the tournament showcases: placeholder teams and check ins
 * - the tournament friend codes, the latest game result time of each match and the session user's
 *   friend code
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		for (const [column, name] of [
			["opponentOne", "tournament_match_opponent_one_id_chat_room_id"],
			["opponentTwo", "tournament_match_opponent_two_id_chat_room_id"],
		] as const) {
			await trx.schema
				.createIndex(name)
				.on("TournamentMatch")
				.columns([sql`${sql.ref(column)} ->> '$.id'`, "chatRoomId"])
				.where(sql.ref("chatRoomId"), "is not", null)
				.execute();
		}

		await trx.schema
			.createIndex("tournament_team_id_chat_room_id")
			.on("TournamentTeam")
			.columns(["id", "chatRoomId"])
			.where(sql.ref("chatRoomId"), "is not", null)
			.execute();

		await trx.schema.dropIndex("tournament_team_tournament_id").execute();
		await trx.schema
			.createIndex("tournament_team_tournament_id_is_placeholder")
			.on("TournamentTeam")
			.columns(["tournamentId", "isPlaceholder"])
			.execute();

		await trx.schema
			.dropIndex("tournament_team_check_in_tournament_team_id")
			.execute();
		await trx.schema
			.createIndex("tournament_team_check_in_tournament_team_id_checked_in_at")
			.on("TournamentTeamCheckIn")
			.columns(["tournamentTeamId", "checkedInAt"])
			.execute();

		await trx.schema
			.dropIndex("tournament_team_member_user_id_is_looking")
			.execute();
		await trx.schema
			.createIndex("tournament_team_member_user_id_is_looking_team_id")
			.on("TournamentTeamMember")
			.columns(["userId", "isLooking", "tournamentTeamId"])
			.execute();

		await trx.schema
			.dropIndex("tournament_team_member_tournament_team_id")
			.execute();
		await trx.schema
			.createIndex("tournament_team_member_tournament_team_id_role_created_at")
			.on("TournamentTeamMember")
			.columns(["tournamentTeamId", "role", "createdAt", "userId"])
			.execute();

		await trx.schema
			.createIndex("seeding_skill_user_id_type_ordinal")
			.on("SeedingSkill")
			.columns(["userId", "type", "ordinal"])
			.execute();

		await trx.schema.dropIndex("user_friend_code_user_id").execute();
		await trx.schema
			.createIndex("user_friend_code_user_id_created_at")
			.on("UserFriendCode")
			.columns(["userId", "createdAt", "friendCode"])
			.execute();

		await trx.schema
			.dropIndex("tournament_match_game_result_match_id_winner_team_id_ko")
			.execute();
		await trx.schema
			.createIndex(
				"tournament_match_game_result_match_id_winner_team_id_ko_created_at",
			)
			.on("TournamentMatchGameResult")
			.columns(["matchId", "winnerTeamId", "ko", "createdAt"])
			.execute();
	});
}
