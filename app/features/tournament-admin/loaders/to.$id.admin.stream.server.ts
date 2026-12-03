import { type LoaderFunctionArgs, redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import {
	startedBracketChannels,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import { tournamentPage } from "~/utils/urls";

export type TournamentAdminStreamLoaderData = Awaited<
	ReturnType<typeof loader>
>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = requireUser();
	const { tournament, tournamentId } = await tournamentFromParams(params, {
		for: "view",
	});

	if (tournament.ctx.isFinalized || !tournament.isOrganizerOrStreamer(user)) {
		throw redirect(tournamentPage(tournamentId));
	}

	const now = Date.now();
	const stationsState = await tournamentStationsState(tournament);

	return {
		...StreamQueueBoard.build(tournament, {
			now,
			stations: stationsState
				? {
						stationIds: stationsState.stations.map((station) => station.id),
						placements: stationsState.placements,
					}
				: null,
		}),
		now,
		canEditChannels: tournament.isOrganizer(user),
		topics: [
			tournamentChannel(tournamentId),
			...startedBracketChannels(tournament),
		],
	};
};
