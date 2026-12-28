import * as v from "valibot";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import {
	notFound,
	notFoundIfNullish,
	parseParams,
} from "~/utils/http-errors.server";
import { coerceNumber, id } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentBracketStandingsResponse } from "../schema";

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
	if (bracket.preview) notFound();

	const result: GetTournamentBracketStandingsResponse = {
		finished: bracket.standingsAreFinal,
		standings: bracket.liveStandings.map((standing) => ({
			tournamentTeamId: standing.team.id,
			placement: standing.placement,
			groupId: standing.groupId,
			stats: standing.stats
				? {
						setWins: standing.stats.setWins,
						setLosses: standing.stats.setLosses,
						mapWins: standing.stats.mapWins,
						mapLosses: standing.stats.mapLosses,
						koCount: standing.stats.koCount,
						winsAgainstTied: standing.stats.winsAgainstTied,
						lossesAgainstTied: standing.stats.lossesAgainstTied,
						opponentSetWinPercentage: standing.stats.opponentSetWinPercentage,
						opponentMapWinPercentage: standing.stats.opponentMapWinPercentage,
					}
				: undefined,
		})),
	};

	return Response.json(result);
};
