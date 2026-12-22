import type { LoaderFunctionArgs } from "react-router";
import {
	requireVisibleTournament,
	tournamentPlayersCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { parseParams } from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import type { GetTournamentPlayersResponse } from "../schema";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { id: tournamentId } = parseParams({
		params,
		schema: idObject,
	});
	await requireVisibleTournament(tournamentId);

	const participants: GetTournamentPlayersResponse =
		await tournamentPlayersCached(tournamentId);

	return Response.json(participants);
};
