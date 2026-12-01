/** Where the stream queue mutations of the tournament are posted to, from the stream page and the match page alike. */
export const tournamentStreamQueueRoute = (tournamentId: number) =>
	`/to/${tournamentId}/stream-queue`;
