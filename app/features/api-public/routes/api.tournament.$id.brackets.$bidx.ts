import * as v from "valibot";
import { instantToSeconds } from "~/db/database-time";
import type { Bracket } from "~/features/tournament-bracket/core/Bracket";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import { coerceNumber, id } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentBracketResponse } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	id,
	bidx: v.pipe(coerceNumber(), v.integer()),
});

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId, bidx } = parseParams({
		params,
		schema: paramsSchema,
	});

	const tournament = await requireVisibleTournament(tournamentId);

	const bracket = notFoundIfNullish(tournament.bracketByIdx(bidx));

	const result: GetTournamentBracketResponse = {
		data: dataWithTimesInSeconds(bracket.data),
		teams: teams(bracket),
		meta: {
			teamsPerGroup:
				bracket.type === "round_robin"
					? bracket.settings?.teamsPerGroup
					: undefined,
			groupCount:
				bracket.type === "swiss" ? bracket.settings?.groupCount : undefined,
			roundCount:
				bracket.type === "swiss" ? bracket.settings?.roundCount : undefined,
		},
	};

	return Response.json(result);
};

function dataWithTimesInSeconds(
	data: BracketData,
): GetTournamentBracketResponse["data"] {
	return {
		...data,
		stage: data.stage.map((stage) => ({
			...stage,
			createdAt: stage.createdAt && instantToSeconds(stage.createdAt),
		})),
		round: data.round.map((round) => ({
			...round,
			isPlayableAt: round.isPlayableAt && instantToSeconds(round.isPlayableAt),
		})),
		match: data.match.map((match) => ({
			...match,
			startedAt: match.startedAt && instantToSeconds(match.startedAt),
			scheduledAt: match.scheduledAt && instantToSeconds(match.scheduledAt),
		})),
	};
}

function teams(bracket: Bracket) {
	const pending = bracket.teamsPendingCheckIn ?? [];
	const checkedIn = bracket.participantTournamentTeamIds.filter(
		(teamId) => !pending.includes(teamId),
	);

	return checkedIn
		.map((teamId) => ({
			id: teamId,
			checkedIn: true,
		}))
		.concat(
			pending.map((teamId) => ({
				id: teamId,
				checkedIn: false,
			})),
		);
}
