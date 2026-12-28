import {
	requireVisibleTournament,
	tournamentPlayersCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { parseParams } from "~/utils/http-errors.server";
import { idObject } from "~/utils/schema";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentPlayersResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});
	await requireVisibleTournament(tournamentId);

	const participants: GetTournamentPlayersResponse =
		await tournamentPlayersCached(tournamentId);

	return Response.json(participants);
};
