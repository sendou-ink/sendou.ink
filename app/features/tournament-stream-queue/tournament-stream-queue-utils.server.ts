import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { notifyTournamentStatusChanged } from "~/features/tournament-bracket/core/Tournament.server";
import {
	startedBracketChannels,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import { tournamentStationsChannel } from "~/features/tournament-stations/tournament-stations-utils";
import type * as StreamQueue from "./core/StreamQueue";
import * as StreamQueueBoard from "./core/StreamQueueBoard";

/**
 * Each cast channel's stream queue and the upcoming list as the stream page and the broadcast dashboard show them,
 * estimated from now, plus the event topics whose events change them.
 */
export async function streamQueueBoardData(tournament: Tournament) {
	const now = Temporal.Now.instant().epochMilliseconds;
	const stationsState = await tournamentStationsState(tournament);

	return {
		...StreamQueueBoard.build(tournament, {
			now,
			stations: stationsState
				? {
						stations: stationsState.stations,
						placements: stationsState.placements,
					}
				: null,
		}),
		now,
		topics: [
			tournamentChannel(tournament.ctx.id),
			...startedBracketChannels(tournament),
			// the stations board changes the queue of a stream station's channel
			...(tournament.isLan
				? [tournamentStationsChannel(tournament.ctx.id)]
				: []),
		],
	};
}

/**
 * Tells everyone concerned the stream queues changed: the tournament's pages, the broadcasts featuring the queues'
 * matches (at once, not after the throttled tournament event), the match pages of `changedEntries` (those added,
 * removed, released or put on stream) and the header status of the teams whose match was held among them.
 */
export async function notifyStreamQueueChanged(
	tournament: Tournament,
	changedEntries: StreamQueue.StreamQueueEntry[],
) {
	const tournamentId = tournament.ctx.id;
	const matchIdsOf = (entries: StreamQueue.StreamQueueEntry[]) =>
		entries.flatMap((entry) => (entry.matchId === null ? [] : [entry.matchId]));

	BroadcastHub.refreshTournament(tournamentId);

	await notifyTournamentStatusChanged(
		tournamentId,
		matchIdsOf(changedEntries.filter((entry) => entry.isHeld)).flatMap(
			(matchId) => memberUserIdsOf(tournament, matchId),
		),
	);

	ChatSystemMessage.send([
		{ channel: tournamentChannel(tournamentId) },
		...matchIdsOf(changedEntries).map((matchId) => ({
			channel: tournamentMatchChannel(matchId),
		})),
	]);
}

function memberUserIdsOf(tournament: Tournament, matchId: number) {
	const bracketIdx = tournament.matchIdToBracketIdx(matchId);
	const match =
		bracketIdx !== null
			? tournament
					.bracketByIdx(bracketIdx)
					?.data.match.find((candidate) => candidate.id === matchId)
			: undefined;

	return [match?.opponent1?.id, match?.opponent2?.id].flatMap((teamId) =>
		typeof teamId === "number"
			? (tournament.teamById(teamId)?.memberUserIds ?? [])
			: [],
	);
}
