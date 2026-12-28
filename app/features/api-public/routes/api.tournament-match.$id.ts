import { db } from "~/db/sql";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import { resolveMatchMapList } from "~/features/tournament-match/core/mapList.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseMaplistSource } from "~/modules/tournament-map-list-generator/source";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { jsonArrayFrom } from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL, tournamentMatchPage } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentMatchResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const t = await getFixedTForLanguage("en", ["game-misc"]);
	const { id: matchId } = parseParams({
		params,
		schema: idObject,
	});

	const match = notFoundIfNullish(
		await db
			.selectFrom("TournamentMatch")
			.innerJoin(
				"TournamentStage",
				"TournamentStage.id",
				"TournamentMatch.stageId",
			)
			.innerJoin("Tournament", "Tournament.id", "TournamentStage.tournamentId")
			.innerJoin(
				"TournamentRound",
				"TournamentRound.id",
				"TournamentMatch.roundId",
			)
			.select(({ eb }) => [
				"TournamentStage.tournamentId",
				"TournamentMatch.id",
				"TournamentMatch.opponentOne",
				"TournamentMatch.opponentTwo",
				"TournamentMatch.winnerSide",
				"Tournament.mapPickingStyle",
				"TournamentRound.maps as roundMaps",
				jsonArrayFrom(
					eb
						.selectFrom("TournamentMatchGameResult")
						.select(({ eb: innerEb }) => [
							"TournamentMatchGameResult.stageId",
							"TournamentMatchGameResult.mode",
							"TournamentMatchGameResult.winnerTeamId",
							"TournamentMatchGameResult.source",
							"TournamentMatchGameResult.ko",
							jsonArrayFrom(
								innerEb
									.selectFrom("TournamentMatchGameResultParticipant")
									.select("TournamentMatchGameResultParticipant.userId")
									.whereRef(
										"TournamentMatchGameResultParticipant.matchGameResultId",
										"=",
										"TournamentMatchGameResult.id",
									),
							).as("participants"),
						])
						.where("TournamentMatchGameResult.matchId", "=", matchId)
						.orderBy("TournamentMatchGameResult.number", "asc"),
				).as("playedMapList"),
			])
			.where("TournamentMatch.id", "=", matchId)
			.executeTakeFirst(),
	);

	const tournament = await requireVisibleTournament(match.tournamentId);

	const mapList = async (): Promise<GetTournamentMatchResponse["mapList"]> => {
		const { opponentOne, opponentTwo } = match;
		if (!opponentOne?.id || !opponentTwo?.id) {
			return null;
		}

		const playedMaps = match.playedMapList.map((playedMap) => ({
			map: {
				mode: playedMap.mode,
				stage: {
					id: playedMap.stageId,
					name: t(`game-misc:STAGE_${playedMap.stageId}`),
				},
			},
			participatedUserIds: playedMap.participants.map((p) => p.userId),
			winnerTeamId: playedMap.winnerTeamId,
			source: parseMaplistSource(playedMap.source),
			ko: playedMap.ko !== null ? Boolean(playedMap.ko) : null,
		}));

		if (match.winnerSide) return playedMaps;

		const upcomingMaps = (
			(await resolveMatchMapList({ match, tournament })) ?? []
		)
			.filter((mapListMap) => !mapListMap.bannedByTournamentTeamId)
			.slice(playedMaps.length)
			.map((mapListMap) => {
				return {
					map: {
						mode: mapListMap.mode,
						stage: {
							id: mapListMap.stageId,
							name: t(`game-misc:STAGE_${mapListMap.stageId}`),
						},
					},
					participatedUserIds: null,
					winnerTeamId: null,
					source: mapListMap.source,
					ko: null,
				};
			});

		return [...playedMaps, ...upcomingMaps];
	};

	const { bracketName, roundNameWithoutMatchIdentifier } =
		tournament.matchContextNamesById(matchId);

	const result: GetTournamentMatchResponse = {
		teamOne: match.opponentOne?.id
			? {
					id: match.opponentOne.id,
					score: match.opponentOne.score ?? 0,
				}
			: null,
		teamTwo: match.opponentTwo?.id
			? {
					id: match.opponentTwo.id,
					score: match.opponentTwo.score ?? 0,
				}
			: null,
		url: `${SENDOU_INK_BASE_URL}${tournamentMatchPage({ tournamentId: match.tournamentId, matchId })}`,
		mapList: await mapList(),
		bracketName: bracketName ?? null,
		roundName: roundNameWithoutMatchIdentifier ?? null,
	};

	return Response.json(result);
};
