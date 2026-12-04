import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	startedBracketChannels,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import * as StreamQueueBoard from "./core/StreamQueueBoard";

/**
 * Each cast channel's stream queue and the upcoming list as the stream page and the broadcast dashboard show them,
 * estimated from now, plus the event topics whose events change them.
 */
export async function streamQueueBoardData(tournament: Tournament) {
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
		topics: [
			tournamentChannel(tournament.ctx.id),
			...startedBracketChannels(tournament),
		],
	};
}
