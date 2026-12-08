import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	startedBracketChannels,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";

/** Channel of the tournament's stations board: queue changes go here so other viewers of the tournament don't refetch. */
export const tournamentStationsChannel = (tournamentId: number) =>
	`${tournamentChannel(tournamentId)}__stations`;

/** Event channels whose events change the tournament's stations board: its queues, the tournament and the started brackets' matches. */
export function stationsBoardTopics(tournament: Tournament) {
	return [
		tournamentChannel(tournament.ctx.id),
		tournamentStationsChannel(tournament.ctx.id),
		...startedBracketChannels(tournament),
	];
}
