import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	refreshTournamentCache,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import { notifyStreamQueueChanged } from "~/features/tournament-stream-queue/tournament-stream-queue-utils.server";
import * as TournamentStationRepository from "../TournamentStationRepository.server";
import { notifyStationsChanged } from "./notifyStationsChanged.server";
import * as StationAutoAssignment from "./StationAutoAssignment";
import { updateStationNotifications } from "./stationNotifications.server";

const passByTournamentId = new Map<number, Promise<void>>();

/**
 * Puts the match each stream station plays on stream (nobody presses Next match for a stream station: when the
 * on-stream match is over or can't be played, the first playable match of the channel's queue takes its place) and
 * the playable matches no one placed on the free stations, see {@link StationAutoAssignment}, then schedules the
 * notifications telling teams their match's station ({@link updateStationNotifications}). Call after a write that can
 * make matches playable, free a station, move a match or change a stream queue, once the tournament's data cache is
 * cleared. Takes the tournament as loaded before the write: online tournaments return without loading anything.
 */
export async function autoAssignStations(tournament: Tournament) {
	if (!tournament.isLan) return;

	const tournamentId = tournament.ctx.id;
	// one at a time per tournament: two passes reading the same free station would both fill it
	const pass = (passByTournamentId.get(tournamentId) ?? Promise.resolve())
		.catch(() => {})
		.then(async () => {
			let current = await refreshTournamentCache(tournamentId);
			if (await putStreamStationMatchesOnStream(current)) {
				current = await refreshTournamentCache(tournamentId);
			}
			await assignFreeStations(current);
			await updateStationNotifications(current);
		})
		.finally(() => {
			if (passByTournamentId.get(tournamentId) === pass) {
				passByTournamentId.delete(tournamentId);
			}
		});
	passByTournamentId.set(tournamentId, pass);

	return pass;
}

async function putStreamStationMatchesOnStream(tournament: Tournament) {
	if (tournament.ctx.isFinalized || tournament.ctx.streamQueue.length === 0) {
		return false;
	}

	const tournamentId = tournament.ctx.id;
	const changedEntries: StreamQueue.StreamQueueEntryWithStatus[] = [];
	for (const station of await TournamentStationRepository.findAllByTournamentId(
		tournamentId,
	)) {
		if (!station.castAccount) continue;

		const channelEntries = StreamQueue.ofChannel(
			tournament.ctx.streamQueue,
			station.castAccount,
		);
		const played = StreamQueue.stationEntry(channelEntries);
		if (!played || played.isOnStream) continue;

		const onStream = channelEntries.find((entry) => entry.isOnStream);
		await TournamentStreamQueueRepository.putOnStreamById(played.id, {
			requeuePrevious: onStream?.status === "WAITING_FOR_TEAMS",
		});
		changedEntries.push(played, ...(onStream ? [onStream] : []));
	}
	if (changedEntries.length === 0) return false;

	clearTournamentDataCache(tournamentId, { keepRosters: true });
	notifyStationsChanged({
		tournament,
		matchIds: changedEntries.flatMap((entry) =>
			entry.matchId === null ? [] : [entry.matchId],
		),
	});
	await notifyStreamQueueChanged(tournament, changedEntries);

	return true;
}

async function assignFreeStations(tournament: Tournament) {
	if (!tournament.autoAssignsStations || tournament.ctx.isFinalized) return;

	const tournamentId = tournament.ctx.id;
	// a stream station plays its channel's stream queue only
	const stationIds = (
		await TournamentStationRepository.findAllByTournamentId(tournamentId)
	).flatMap((station) => (station.castAccount ? [] : [station.id]));
	if (stationIds.length === 0) return;

	const assignments = StationAutoAssignment.assignments({
		tournament,
		stationIds,
		placedMatches:
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
	});
	if (assignments.length === 0) return;

	await TournamentStationRepository.insertAutoAssignedMatches(assignments);
	notifyStationsChanged({
		tournament,
		matchIds: assignments.map((assignment) => assignment.matchId),
		revalidateScope: "MATCH_RESULTS",
	});
}
