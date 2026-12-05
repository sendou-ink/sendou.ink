import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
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
		const fromStreamStation = streamEntry
			? stations.find(
					(candidate) =>
						candidate.castAccount &&
						LiveStream.isSameAccount(candidate.castAccount, streamEntry),
				)
			: undefined;
		const matchName = StationsBoard.matchName(tournament, body.matchId);

		const isPlayedOnStreamStation =
			streamEntry !== undefined &&
			fromStreamStation !== undefined &&
			StreamQueue.stationEntry(
				StreamQueue.ofChannel(tournament.ctx.streamQueue, streamEntry),
			)?.id === streamEntry.id;
		errorToastIfFalsy(
			!isPlayedOnStreamStation ||
				stationId === fromStreamStation.id ||
				body.isConfirmed,
			"The match is being played on the stream station, confirm taking it off",
		);

		if (station?.castAccount) {
			const channel = station.castAccount;
			errorToastIfFalsy(
				!streamEntry?.isOnStream ||
					LiveStream.isSameAccount(streamEntry, channel) ||
					fromStreamStation,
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
					columnMatchIds: placements.flatMap((placement) =>
						placement.stationId === station.id ? [placement.matchId] : [],
					),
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
 * station's unfinished matches (the on-stream one first). `null` = last.
 */
function entryIdAtBoardIndex({
	tournament,
	columnMatchIds,
	movedMatchId,
	index,
}: {
	tournament: Tournament;
	/** The station's queue in order, see `TournamentStationRepository.findMatchPlacementsByTournamentId`. */
	columnMatchIds: number[];
	movedMatchId: number;
	index: number;
}) {
	const column = columnMatchIds.flatMap((matchId) => {
		const entry = tournament.streamQueueEntryByMatchId(matchId);

		return entry &&
			matchId !== movedMatchId &&
			tournament.matchIdToBracketIdx(matchId) !== null &&
			tournament.matchStatusById(matchId) !== "COMPLETED"
			? [entry]
			: [];
	});

	const target = column[index];
	if (!target) return null;
	if (!target.isOnStream) return target.id;

	return (
		StreamQueue.ofChannel(tournament.ctx.streamQueue, target).find(
			(entry) => !entry.isOnStream && entry.matchId !== movedMatchId,
		)?.id ?? null
	);
}
