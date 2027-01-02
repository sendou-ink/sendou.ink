import * as R from "remeda";
import { db } from "~/db/sql";
import { isSameReplayCode } from "~/features/scanner/core/replay-code";
import * as ReplayCodes from "~/features/scanner-ingest/core/ReplayCodes";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseMaplistSource } from "~/modules/tournament-map-list-generator/source";
import { parseParams } from "~/utils/http-errors.server";
import { jsonArrayFrom } from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL, tournamentMatchPage } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentMatchesResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const t = await getFixedTForLanguage("en", ["game-misc"]);
	const { id: tournamentId } = parseParams({ params, schema: idObject });

	const tournament = await requireVisibleTournament(tournamentId);

	const playedMaps = await db
		.selectFrom("TournamentMatchGameResult")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchGameResult.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select(({ eb }) => [
			"TournamentMatchGameResult.id",
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.stageId",
			"TournamentMatchGameResult.mode",
			"TournamentMatchGameResult.winnerTeamId",
			"TournamentMatchGameResult.source",
			"TournamentMatchGameResult.ko",
			jsonArrayFrom(
				eb
					.selectFrom("TournamentMatchGameResultParticipant")
					.select("TournamentMatchGameResultParticipant.userId")
					.whereRef(
						"TournamentMatchGameResultParticipant.matchGameResultId",
						"=",
						"TournamentMatchGameResult.id",
					),
			).as("participants"),
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.orderBy("TournamentMatchGameResult.matchId", "asc")
		.orderBy("TournamentMatchGameResult.number", "asc")
		.execute();

	const playedMapsByMatchId = R.groupBy(playedMaps, (map) => map.matchId);
	const replaysByMatchGameResultId = await viewableReplays(tournamentId);

	const result: GetTournamentMatchesResponse = tournament.brackets.flatMap(
		(bracket, bracketIdx) => {
			if (bracket.preview) return [];

			return bracket.data.match.flatMap((match) => {
				if (!match.opponent1?.id || !match.opponent2?.id) return [];

				const teamOne = {
					id: match.opponent1.id,
					score: match.opponent1.score ?? 0,
				};
				const teamTwo = {
					id: match.opponent2.id,
					score: match.opponent2.score ?? 0,
				};

				return [
					{
						id: match.id,
						bracketIdx,
						bracketName: bracket.name,
						roundName:
							tournament.matchContextNamesById(match.id)
								.roundNameWithoutMatchIdentifier ?? null,
						teamOne,
						teamTwo,
						winnerTeamId:
							match.winnerSide === "opponent1"
								? teamOne.id
								: match.winnerSide === "opponent2"
									? teamTwo.id
									: null,
						playedMaps: (playedMapsByMatchId[match.id] ?? []).map(
							(playedMap) => ({
								map: {
									mode: playedMap.mode,
									stage: {
										id: playedMap.stageId,
										name: t(`game-misc:STAGE_${playedMap.stageId}`),
									},
								},
								participatedUserIds: playedMap.participants.map(
									(participant) => participant.userId,
								),
								winnerTeamId: playedMap.winnerTeamId,
								source: parseMaplistSource(playedMap.source),
								ko: playedMap.ko !== null ? Boolean(playedMap.ko) : null,
								replays: replaysByMatchGameResultId.get(playedMap.id) ?? [],
							}),
						),
						url: `${SENDOU_INK_BASE_URL}${tournamentMatchPage({ tournamentId, matchId: match.id })}`,
					},
				];
			});
		},
	);

	return Response.json(result);
};

/** Every linked replay code per game result that still opens, earliest link first, OCR jitter variants of one code collapsed. */
async function viewableReplays(tournamentId: number) {
	const now = Temporal.Now.instant();
	const result = new Map<
		number,
		Array<{ userId: number; replayCode: string }>
	>();

	for (const row of await ScannerIngestRepository.findReplayCodesByTournamentId(
		{
			tournamentId,
			uploadedAfter: ReplayCodes.viewableUploadedAfter(now),
		},
	)) {
		const replayCode = row.replayCode.trim();
		if (!replayCode) continue;
		if (!ReplayCodes.isViewable({ uploadedAt: row.createdAt, now })) continue;

		const replays = result.get(row.matchGameResultId) ?? [];
		if (
			replays.some((replay) => isSameReplayCode(replay.replayCode, replayCode))
		)
			continue;

		replays.push({ userId: row.povUserId, replayCode });
		result.set(row.matchGameResultId, replays);
	}

	return result;
}
