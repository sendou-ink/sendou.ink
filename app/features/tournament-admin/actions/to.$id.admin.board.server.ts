import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as StationsBoard from "~/features/tournament-stations/core/StationsBoard";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { stationsBoardActionSchema } from "~/features/tournament-stations/tournament-stations-schemas";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";

export const action = defineAction(
	{ body: stationsBoardActionSchema },
	async ({ params, body }) => {
		const { tournament, tournamentId, user } = await tournamentFromParams(
			params,
			{ for: "action" },
		);
		errorToastIfFalsy(
			tournament.isOrganizerOrStreamer(user),
			"Only organizers and streamers can move matches",
		);
		errorToastIfFalsy(
			tournament.isLan && !tournament.ctx.isFinalized,
			"Stations can't be edited",
		);

		errorToastIfFalsy(
			tournament.matchIdToBracketIdx(body.matchId) !== null &&
				tournament.matchStatusById(body.matchId) !== "COMPLETED",
			"Match not found or already finished",
		);

		const stations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);
		const stationId = body.stationId ?? null;
		const station =
			stationId !== null
				? stations.find((candidate) => candidate.id === stationId)
				: null;
		errorToastIfFalsy(station !== undefined, "Unknown station");

		const placements =
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			);
		const fromStationId =
			placements.find((placement) => placement.matchId === body.matchId)
				?.stationId ?? null;
		const streamEntry = tournament.streamQueueEntryByMatchId(body.matchId);
		const matchName = StationsBoard.matchName(tournament, body.matchId);

		if (station?.castAccount) {
			const channel = station.castAccount;
			errorToastIfFalsy(
				!streamEntry?.isOnStream ||
					LiveStream.isSameAccount(streamEntry, channel),
				"The match is on stream on another channel",
			);

			await TournamentStreamQueueRepository.placeOnStreamStation({
				tournamentId,
				queued: {
					channel,
					matchId: body.matchId,
					pair: StreamQueueBoard.pairOfMatch(tournament, body.matchId),
				},
				beforeEntryId: entryIdAtBoardIndex({
					tournament,
					channel,
					movedMatchId: body.matchId,
					index: body.index,
				}),
				audit: {
					matchName,
					fromStationName:
						stations.find((candidate) => candidate.id === fromStationId)
							?.name ?? null,
					toStationName: station.name,
				},
			});
		} else {
			const fromStreamStation = streamEntry
				? stations.find(
						(candidate) =>
							candidate.castAccount &&
							LiveStream.isSameAccount(candidate.castAccount, streamEntry),
					)
				: undefined;
			errorToastIfFalsy(
				!fromStreamStation || !streamEntry?.isOnStream,
				"The match is on stream, take it off stream first",
			);

			const moved = await TournamentStationRepository.moveMatch({
				matchId: body.matchId,
				stationId,
				index: body.index,
				audit: { tournamentId, matchName },
				fromStreamQueue:
					fromStreamStation && streamEntry
						? { entryId: streamEntry.id, stationId: fromStreamStation.id }
						: undefined,
			});
			errorToastIfFalsy(moved, "Unknown station");
		}

		if (streamEntry || station?.castAccount) {
			clearTournamentDataCache(tournamentId);
			BroadcastHub.refreshTournament(tournamentId);
		}
		notifyStationsChanged({ tournament, matchIds: [body.matchId] });
		await autoAssignStations(tournament);

		return null;
	},
);

/**
 * The entry the match goes in front of when dropped at `index` of the stream station's column, which lists the
 * channel's unfinished matches (the on-stream one first). `null` = last.
 */
function entryIdAtBoardIndex({
	tournament,
	channel,
	movedMatchId,
	index,
}: {
	tournament: Tournament;
	channel: StreamAccount;
	movedMatchId: number;
	index: number;
}) {
	const entries = StreamQueue.ofChannel(tournament.ctx.streamQueue, channel);
	const queued = entries.filter((entry) => !entry.isOnStream);
	const column = [
		...entries.filter((entry) => entry.isOnStream),
		...queued,
	].filter(
		(entry) =>
			entry.matchId !== null &&
			entry.matchId !== movedMatchId &&
			tournament.matchIdToBracketIdx(entry.matchId) !== null &&
			tournament.matchStatusById(entry.matchId) !== "COMPLETED",
	);

	const target = column[index];
	if (!target) return null;
	if (!target.isOnStream) return target.id;

	return queued.find((entry) => entry.matchId !== movedMatchId)?.id ?? null;
}
