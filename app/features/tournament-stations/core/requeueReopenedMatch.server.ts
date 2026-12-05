import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchVodRepository from "~/features/tournament-bracket/TournamentMatchVodRepository.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import * as TournamentStationRepository from "../TournamentStationRepository.server";
import * as MatchStations from "./MatchStations";
import { notifyStationsChanged } from "./notifyStationsChanged.server";

/**
 * A reopened match keeps its place at the front of its station's queue, where finished matches stay, which
 * would put it ahead of the match played there now. Moves it right behind that one instead, so it's played next.
 * A match that was cast on a stream station's channel left the stream queue when the station moved on: it goes back
 * in front of that queue. Takes the tournament as it is after the reopen.
 */
export async function requeueReopenedMatch({
	tournament,
	matchId,
}: {
	tournament: Tournament;
	matchId: number;
}) {
	if (!tournament.isLan) return;

	const placements =
		await TournamentStationRepository.findMatchPlacementsByTournamentId(
			tournament.ctx.id,
		);
	const stationId = placements.find(
		(placement) => placement.matchId === matchId,
	)?.stationId;
	if (stationId === undefined) {
		await requeueOnStreamStation({ tournament, matchId });
		return;
	}
	if (stationId === null) return;

	const othersUnfinished = placements.filter((placement) => {
		const status = MatchStations.queuedMatchStatus(
			tournament,
			placement.matchId,
		);

		return (
			placement.stationId === stationId &&
			placement.matchId !== matchId &&
			status !== null &&
			status !== "COMPLETED"
		);
	});
	const nowMatchId = MatchStations.nowMatchIdByStationId({
		tournament,
		placements: othersUnfinished,
	}).get(stationId);
	const nowIdx = othersUnfinished.findIndex(
		(placement) => placement.matchId === nowMatchId,
	);

	await TournamentStationRepository.reorderQueuedMatch({
		matchId,
		index: nowIdx + 1,
	});
	notifyStationsChanged({ tournament, matchIds: [matchId] });
}

async function requeueOnStreamStation({
	tournament,
	matchId,
}: {
	tournament: Tournament;
	matchId: number;
}) {
	if (tournament.streamQueueEntryByMatchId(matchId)) return;

	const tournamentId = tournament.ctx.id;
	const cast = (
		await TournamentMatchVodRepository.findCastedMatchHistoryByTournamentId(
			tournamentId,
		)
	).find((casted) => casted.matchId === matchId);
	if (!cast) return;

	const streamStation = (
		await TournamentStationRepository.findAllByTournamentId(tournamentId)
	).find(
		(station) =>
			station.castAccount &&
			LiveStream.isSameAccount(station.castAccount, cast),
	);
	if (!streamStation?.castAccount) return;

	await TournamentStreamQueueRepository.placeOnStreamStation({
		tournamentId,
		queued: {
			channel: streamStation.castAccount,
			matchId,
			pair: StreamQueueBoard.pairOfMatch(tournament, matchId),
		},
		beforeEntryId:
			StreamQueue.ofChannel(tournament.ctx.streamQueue, cast).find(
				(entry) => !entry.isOnStream,
			)?.id ?? null,
		audit: null,
	});
	clearTournamentDataCache(tournamentId, { keepRosters: true });
	notifyStationsChanged({ tournament, matchIds: [matchId] });
}
