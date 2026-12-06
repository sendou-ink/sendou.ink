import type { Kysely } from "kysely";

/**
 * Replaces `tournament_match_game_result_participant_match_game_result_id`, kept so far for
 * `findAllResultsByTournamentId` (see `20260821190130-drop-redundant-prefix-indexes`), with an
 * index covering that read: it seeks every game result of a tournament and then looked up each
 * participant's team from the table. The participant read of a big tournament measured
 * ~16ms -> ~13ms.
 */
export async function up(db: Kysely<any>): Promise<void> {
	await db.transaction().execute(async (trx) => {
		await trx.schema
			.dropIndex(
				"tournament_match_game_result_participant_match_game_result_id",
			)
			.execute();
		await trx.schema
			.createIndex(
				"tournament_match_game_result_participant_match_game_result_id_user_id_team_id",
			)
			.on("TournamentMatchGameResultParticipant")
			.columns(["matchGameResultId", "userId", "tournamentTeamId"])
			.execute();
	});
}
