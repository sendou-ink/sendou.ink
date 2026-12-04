import type { Transaction } from "kysely";
import * as R from "remeda";
import { db } from "~/db/sql";
import type { DB, DBBoolean, Tables } from "~/db/tables";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import * as TournamentAuditLogRepository from "~/features/tournament/TournamentAuditLogRepository.server";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";

type SetStationsArgs = {
	tournamentId: number;
	/** Every station of the tournament in order, ones left out are deleted along with their queues. */
	stations: Array<{
		/** `null` for a new station. */
		id: number | null;
		name: Tables["TournamentStation"]["name"];
		locationNote: Tables["TournamentStation"]["locationNote"];
		/** The cast channel the station is the stream station of. */
		castAccount: StreamAccount | null;
	}>;
	autoAssign: boolean;
	/** Matches queued on a station that is now linked to a channel, put in front of the channel's queue in this order. */
	queuedFromStations?: TournamentStreamQueueRepository.QueuedMatch[];
};

/** Stations of the tournament in their order. */
export function findAllByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentStation")
		.select([
			"TournamentStation.id",
			"TournamentStation.name",
			"TournamentStation.locationNote",
			"TournamentStation.castAccount",
		])
		.where("TournamentStation.tournamentId", "=", tournamentId)
		.orderBy("TournamentStation.position", "asc")
		.execute();
}

/**
 * Matches placed on the tournament's stations, finished ones included, each station's queue in order.
 * `stationId: null` for a match an organizer moved to the Waiting lane. A stream station's queue is its channel's
 * stream queue (the on-stream match first), its entries with a match.
 */
export async function findMatchPlacementsByTournamentId(tournamentId: number) {
	const stationRows = await findStationPlacementRows(tournamentId);
	const streamStations = (await findAllByTournamentId(tournamentId)).flatMap(
		(station) =>
			station.castAccount
				? [{ id: station.id, castAccount: station.castAccount }]
				: [],
	);
	if (streamStations.length === 0) return stationRows;

	const streamEntries = await db
		.selectFrom("TournamentStreamQueueEntry")
		.select([
			"TournamentStreamQueueEntry.matchId",
			"TournamentStreamQueueEntry.platform",
			"TournamentStreamQueueEntry.account",
		])
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.where("TournamentStreamQueueEntry.matchId", "is not", null)
		.orderBy("TournamentStreamQueueEntry.isOnStream", "desc")
		.orderBy("TournamentStreamQueueEntry.position", "asc")
		.orderBy("TournamentStreamQueueEntry.id", "asc")
		.$narrowType<{ matchId: number }>()
		.execute();

	const streamRows = streamStations.flatMap((station) =>
		streamEntries
			.filter((entry) => LiveStream.isSameAccount(entry, station.castAccount))
			.map((entry) => ({
				matchId: entry.matchId,
				stationId: station.id as number | null,
				isAutoAssigned: 0 as DBBoolean,
			})),
	);
	const streamStationIds = new Set(streamStations.map((station) => station.id));
	const streamMatchIds = new Set(streamRows.map((row) => row.matchId));

	return [
		...stationRows.filter(
			(row) =>
				!streamMatchIds.has(row.matchId) &&
				(row.stationId === null || !streamStationIds.has(row.stationId)),
		),
		...streamRows,
	];
}

function findStationPlacementRows(tournamentId: number) {
	return db
		.selectFrom("TournamentMatchStation")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchStation.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select([
			"TournamentMatchStation.matchId",
			"TournamentMatchStation.stationId",
			"TournamentMatchStation.isAutoAssigned",
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.orderBy("TournamentMatchStation.stationId", "asc")
		.orderBy("TournamentMatchStation.position", "asc")
		.execute();
}

/** The station the teams of each match of the tournament were last notified of, see `stationNotifications.server.ts`. */
export function findNotifiedStationsByTournamentId(tournamentId: number) {
	return db
		.selectFrom("TournamentMatchStationNotification")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchStationNotification.matchId",
		)
		.innerJoin(
			"TournamentStage",
			"TournamentStage.id",
			"TournamentMatch.stageId",
		)
		.select([
			"TournamentMatchStationNotification.matchId",
			"TournamentMatchStationNotification.stationId",
		])
		.where("TournamentStage.tournamentId", "=", tournamentId)
		.execute();
}

/** Remembers the station the match's teams were just notified of. */
export function upsertNotifiedStation({
	matchId,
	stationId,
}: Tables["TournamentMatchStationNotification"]) {
	return db
		.insertInto("TournamentMatchStationNotification")
		.values({ matchId, stationId })
		.onConflict((oc) => oc.column("matchId").doUpdateSet({ stationId }))
		.execute();
}

/**
 * Puts each match on its station as auto-assigned, in front of the queue's unfinished matches (on a station
 * auto-assignment picks they can't be played yet). Skips matches someone placed in the meantime, a stream station's
 * queue included.
 */
export function insertAutoAssignedMatches(
	assignments: Array<{ matchId: number; stationId: number }>,
) {
	return db.transaction().execute(async (trx) => {
		for (const { matchId, stationId } of assignments) {
			const placed = await trx
				.selectFrom("TournamentMatchStation")
				.select("TournamentMatchStation.matchId")
				.where("TournamentMatchStation.matchId", "=", matchId)
				.executeTakeFirst();
			if (placed) continue;
			if (
				await TournamentStreamQueueRepository.isOnStreamStation(trx, matchId)
			) {
				continue;
			}

			await insertIntoQueue(trx, {
				matchId,
				stationId,
				index: 0,
				isAutoAssigned: 1,
			});
		}
	});
}

/**
 * Takes the match off the station it's queued on and puts it in the queue of the given station at `index`,
 * counted among the queue's unfinished matches (finished ones stay at the front). `stationId: null` keeps it in the Waiting
 * lane, where auto-assignment leaves it. The moved match counts as placed by hand from then on.
 * With `audit` a change of station (not a reorder within one) is written to the tournament's audit log.
 * A stream station's queue is its channel's stream queue, see `TournamentStreamQueueRepository.placeOnStreamStation`.
 * Returns `false` without moving it when the station doesn't exist (e.g. deleted meanwhile).
 */
export function moveMatch({
	matchId,
	stationId,
	index,
	audit,
	fromStreamQueue,
}: {
	matchId: number;
	stationId: number | null;
	index: number;
	audit?: { tournamentId: number; matchName: string };
	/** The match is taken off the queue of the stream station it is on. */
	fromStreamQueue?: { entryId: number; stationId: number };
}) {
	return db.transaction().execute(async (trx) => {
		if (stationId !== null) {
			const station = await trx
				.selectFrom("TournamentStation")
				.select("TournamentStation.id")
				.where("TournamentStation.id", "=", stationId)
				.executeTakeFirst();
			if (!station) return false;
		}

		const previousStationId = fromStreamQueue
			? fromStreamQueue.stationId
			: ((
					await trx
						.selectFrom("TournamentMatchStation")
						.select("TournamentMatchStation.stationId")
						.where("TournamentMatchStation.matchId", "=", matchId)
						.executeTakeFirst()
				)?.stationId ?? null);
		if (fromStreamQueue) {
			await TournamentStreamQueueRepository.deleteInTransaction(trx, [
				fromStreamQueue.entryId,
			]);
		}

		if (audit && previousStationId !== stationId) {
			await TournamentAuditLogRepository.insertTournamentEvent(
				{
					tournamentId: audit.tournamentId,
					type: "MATCH_STATION_CHANGED",
					metadata: {
						matchName: audit.matchName,
						fromStationName: await stationName(trx, previousStationId),
						toStationName: await stationName(trx, stationId),
					},
				},
				trx,
			);
		}

		await trx
			.deleteFrom("TournamentMatchStation")
			.where("TournamentMatchStation.matchId", "=", matchId)
			.execute();

		if (stationId === null) {
			await trx
				.insertInto("TournamentMatchStation")
				.values({ matchId, stationId: null, position: 0 })
				.execute();
			return true;
		}

		await insertIntoQueue(trx, {
			matchId,
			stationId,
			index,
			isAutoAssigned: 0,
		});

		return true;
	});
}

/**
 * Moves a match within the queue of the station it's on to `index`, counted among the queue's unfinished matches,
 * keeping whether it was auto-assigned. Does nothing for a match on no station.
 */
export function reorderQueuedMatch({
	matchId,
	index,
}: {
	matchId: number;
	index: number;
}) {
	return db.transaction().execute(async (trx) => {
		const placement = await trx
			.selectFrom("TournamentMatchStation")
			.select([
				"TournamentMatchStation.stationId",
				"TournamentMatchStation.isAutoAssigned",
			])
			.where("TournamentMatchStation.matchId", "=", matchId)
			.executeTakeFirst();
		if (!placement || placement.stationId === null) return;

		await trx
			.deleteFrom("TournamentMatchStation")
			.where("TournamentMatchStation.matchId", "=", matchId)
			.execute();
		await insertIntoQueue(trx, {
			matchId,
			stationId: placement.stationId,
			index,
			isAutoAssigned: placement.isAutoAssigned,
		});
	});
}

/**
 * Replaces the stations of the tournament, keeping the ids (and queued matches) of the existing ones
 * given, and saves whether playable matches are put on stations automatically. A station linked to a cast channel
 * keeps no queue of its own: its channel's stream queue is its queue.
 */
export function setStations({
	tournamentId,
	stations,
	autoAssign,
	queuedFromStations = [],
}: SetStationsArgs) {
	return db.transaction().execute(async (trx) => {
		const keptIds = stations.map((station) => station.id).filter(R.isNonNull);

		let deleteQuery = trx
			.deleteFrom("TournamentStation")
			.where("TournamentStation.tournamentId", "=", tournamentId);
		if (keptIds.length > 0) {
			deleteQuery = deleteQuery.where(
				"TournamentStation.id",
				"not in",
				keptIds,
			);
		}
		await deleteQuery.execute();

		const rows = stations.map((station, position) => ({
			id: station.id,
			values: {
				name: station.name,
				locationNote: station.locationNote,
				castAccount: station.castAccount
					? JSON.stringify({
							platform: station.castAccount.platform,
							account: station.castAccount.account,
						})
					: null,
				position,
			},
		}));

		for (const row of rows) {
			if (row.id === null) continue;

			await trx
				.updateTable("TournamentStation")
				.set(row.values)
				.where("TournamentStation.id", "=", row.id)
				.where("TournamentStation.tournamentId", "=", tournamentId)
				.execute();
		}

		const newStations = rows
			.filter((row) => row.id === null)
			.map((row) => ({ ...row.values, tournamentId }));
		if (newStations.length > 0) {
			await trx.insertInto("TournamentStation").values(newStations).execute();
		}

		await TournamentStreamQueueRepository.prependToQueues(
			trx,
			tournamentId,
			queuedFromStations,
		);
		await TournamentStreamQueueRepository.unplaceStreamStationMatches(
			trx,
			tournamentId,
		);

		const { settings } = await trx
			.selectFrom("Tournament")
			.select("Tournament.settings")
			.where("Tournament.id", "=", tournamentId)
			.executeTakeFirstOrThrow();
		await trx
			.updateTable("Tournament")
			.set({
				settings: JSON.stringify({
					...settings,
					autoAssignStations: autoAssign,
				}),
			})
			.where("Tournament.id", "=", tournamentId)
			.execute();
	});
}

async function stationName(trx: Transaction<DB>, stationId: number | null) {
	if (stationId === null) return null;

	const station = await trx
		.selectFrom("TournamentStation")
		.select("TournamentStation.name")
		.where("TournamentStation.id", "=", stationId)
		.executeTakeFirstOrThrow();

	return station.name;
}

/** Puts the match in the station's queue at `index` among its unfinished matches, finished ones staying at the front. */
async function insertIntoQueue(
	trx: Transaction<DB>,
	{
		matchId,
		stationId,
		index,
		isAutoAssigned,
	}: {
		matchId: number;
		stationId: number;
		index: number;
		isAutoAssigned: DBBoolean;
	},
) {
	const queue = await trx
		.selectFrom("TournamentMatchStation")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentMatchStation.matchId",
		)
		.select([
			"TournamentMatchStation.matchId",
			"TournamentMatchStation.isAutoAssigned",
			"TournamentMatch.winnerSide",
		])
		.where("TournamentMatchStation.stationId", "=", stationId)
		.orderBy("TournamentMatchStation.position", "asc")
		.execute();

	const finished = queue.filter((row) => row.winnerSide !== null);
	const unfinished = queue
		.filter((row) => row.winnerSide === null)
		.toSpliced(index, 0, { matchId, isAutoAssigned, winnerSide: null });

	await trx
		.deleteFrom("TournamentMatchStation")
		.where("TournamentMatchStation.stationId", "=", stationId)
		.execute();
	await trx
		.insertInto("TournamentMatchStation")
		.values(
			[...finished, ...unfinished].map((row, position) => ({
				matchId: row.matchId,
				stationId,
				position,
				isAutoAssigned: row.isAutoAssigned,
			})),
		)
		.execute();
}
