import type { Kysely, Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import * as TournamentAuditLogRepository from "~/features/tournament/TournamentAuditLogRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { DuplicateEntryError } from "~/utils/errors";
import { toDBBoolean } from "~/utils/sql";
import * as StreamQueue from "./core/StreamQueue";

/** A match to put in a channel's queue, with the pair it is queued as when its teams are known. */
export interface QueuedMatch {
	channel: StreamAccount;
	matchId: number;
	pair: StreamQueue.StreamQueuePair | null;
}

/**
 * Appends a match to the end of the channel's queue: an existing one by `matchId`, one not created yet by its `pair`
 * only. The pair of an existing match is stored too when its teams are known. A match queued on the channel's stream
 * station leaves the station it was on. Returns the new entry's id.
 *
 * @throws {DuplicateEntryError} if the match is in a queue already.
 */
export function insert({
	tournamentId,
	channel,
	matchId,
	pair,
	isHeld,
}: {
	tournamentId: number;
	channel: StreamAccount;
	matchId: number | null;
	pair: StreamQueue.StreamQueuePair | null;
	isHeld: boolean;
}) {
	return db.transaction().execute(async (trx) => {
		if (matchId !== null) {
			const existing = await trx
				.selectFrom("TournamentStreamQueueEntry")
				.select("TournamentStreamQueueEntry.id")
				.where("TournamentStreamQueueEntry.matchId", "=", matchId)
				.executeTakeFirst();
			if (existing) {
				throw new DuplicateEntryError("The match is already in a stream queue");
			}
		}

		const last = await trx
			.selectFrom("TournamentStreamQueueEntry")
			.select(({ fn }) =>
				fn.max("TournamentStreamQueueEntry.position").as("position"),
			)
			.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
			.where("TournamentStreamQueueEntry.platform", "=", channel.platform)
			.where("TournamentStreamQueueEntry.account", "=", channel.account)
			.executeTakeFirst();

		const { id } = await trx
			.insertInto("TournamentStreamQueueEntry")
			.values({
				tournamentId,
				platform: channel.platform,
				account: channel.account,
				position: (last?.position ?? -1) + 1,
				matchId,
				bracketIdx: pair?.bracketIdx ?? null,
				roundNumber: pair?.roundNumber ?? null,
				teamOneId: pair?.teamOneId ?? null,
				teamTwoId: pair?.teamTwoId ?? null,
				isHeld: toDBBoolean(isHeld),
			})
			.returning("id")
			.executeTakeFirstOrThrow();
		await unplaceStreamStationMatches(trx, tournamentId);

		return id;
	});
}

/**
 * Puts the match in the queue of the channel's stream station before the entry `beforeEntryId` (last with `null`), as
 * dragging it into the station's column of the stations board does. Moves its entry when it is in a queue already,
 * takes it off the station it was on and writes the change of station to the audit log with `audit`.
 */
export function placeOnStreamStation({
	tournamentId,
	queued: { channel, matchId, pair },
	beforeEntryId,
	audit,
}: {
	tournamentId: number;
	queued: QueuedMatch;
	beforeEntryId: number | null;
	audit: {
		matchName: string;
		fromStationName: string | null;
		toStationName: string;
	} | null;
}) {
	return db.transaction().execute(async (trx) => {
		const existing = await trx
			.selectFrom("TournamentStreamQueueEntry")
			.select([
				"TournamentStreamQueueEntry.id",
				"TournamentStreamQueueEntry.platform",
				"TournamentStreamQueueEntry.account",
			])
			.where("TournamentStreamQueueEntry.matchId", "=", matchId)
			.executeTakeFirst();
		const isSameChannel =
			existing !== undefined && LiveStream.isSameAccount(existing, channel);
		if (existing && !isSameChannel) {
			await deleteInTransaction(trx, [existing.id]);
		}

		const queuedIds = (
			await trx
				.selectFrom("TournamentStreamQueueEntry")
				.select("TournamentStreamQueueEntry.id")
				.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
				.where("TournamentStreamQueueEntry.platform", "=", channel.platform)
				.where("TournamentStreamQueueEntry.account", "=", channel.account)
				.where("TournamentStreamQueueEntry.isOnStream", "=", 0)
				.orderBy("TournamentStreamQueueEntry.position", "asc")
				.orderBy("TournamentStreamQueueEntry.id", "asc")
				.execute()
		)
			.map((row) => row.id)
			.filter((id) => !isSameChannel || id !== existing.id);

		// queued again for the teams the match has now, should it have been flagged for losing its pair
		if (existing && isSameChannel) {
			await trx
				.updateTable("TournamentStreamQueueEntry")
				.set({
					bracketIdx: pair?.bracketIdx ?? null,
					roundNumber: pair?.roundNumber ?? null,
					teamOneId: pair?.teamOneId ?? null,
					teamTwoId: pair?.teamTwoId ?? null,
				})
				.where("TournamentStreamQueueEntry.id", "=", existing.id)
				.execute();
		}

		const entryId =
			existing && isSameChannel
				? existing.id
				: (
						await trx
							.insertInto("TournamentStreamQueueEntry")
							.values({
								tournamentId,
								platform: channel.platform,
								account: channel.account,
								position: 0,
								matchId,
								bracketIdx: pair?.bracketIdx ?? null,
								roundNumber: pair?.roundNumber ?? null,
								teamOneId: pair?.teamOneId ?? null,
								teamTwoId: pair?.teamTwoId ?? null,
							})
							.returning("id")
							.executeTakeFirstOrThrow()
					).id;

		const beforeIdx =
			beforeEntryId === null ? -1 : queuedIds.indexOf(beforeEntryId);
		const ordered = queuedIds.toSpliced(
			beforeIdx === -1 ? queuedIds.length : beforeIdx,
			0,
			entryId,
		);
		await renumber(trx, ordered);
		await unplaceStreamStationMatches(trx, tournamentId);

		if (audit && audit.fromStationName !== audit.toStationName) {
			await TournamentAuditLogRepository.insertTournamentEvent(
				{
					tournamentId,
					type: "MATCH_STATION_CHANGED",
					metadata: audit,
				},
				trx,
			);
		}
	});
}

/**
 * Puts the matches in front of their channels' queues (behind the on-stream match), in the given order, skipping
 * matches in a queue already.
 */
export async function prependToQueues(
	trx: Transaction<DB>,
	tournamentId: number,
	queuedMatches: QueuedMatch[],
) {
	const queuedMatchIds = new Set(
		(
			await trx
				.selectFrom("TournamentStreamQueueEntry")
				.select("TournamentStreamQueueEntry.matchId")
				.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
				.execute()
		).map((row) => row.matchId),
	);
	const toQueue = queuedMatches.filter(
		(queued) => !queuedMatchIds.has(queued.matchId),
	);
	if (toQueue.length === 0) return;

	const entries = await trx
		.selectFrom("TournamentStreamQueueEntry")
		.select([
			"TournamentStreamQueueEntry.platform",
			"TournamentStreamQueueEntry.account",
			"TournamentStreamQueueEntry.position",
		])
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.where("TournamentStreamQueueEntry.isOnStream", "=", 0)
		.execute();

	for (const [idx, { channel, matchId, pair }] of toQueue.entries()) {
		const ofChannel = (candidate: StreamAccount) =>
			LiveStream.isSameAccount(candidate, channel);
		const firstPosition = Math.min(
			0,
			...entries
				.filter((entry) => ofChannel(entry))
				.map((entry) => entry.position),
		);
		const countBefore = toQueue.filter((other) =>
			ofChannel(other.channel),
		).length;
		const countUntil = toQueue
			.slice(0, idx)
			.filter((other) => ofChannel(other.channel)).length;

		await trx
			.insertInto("TournamentStreamQueueEntry")
			.values({
				tournamentId,
				platform: channel.platform,
				account: channel.account,
				position: firstPosition - countBefore + countUntil,
				matchId,
				bracketIdx: pair?.bracketIdx ?? null,
				roundNumber: pair?.roundNumber ?? null,
				teamOneId: pair?.teamOneId ?? null,
				teamTwoId: pair?.teamTwoId ?? null,
			})
			.execute();
	}
}

/**
 * Keeps the stream stations' queues in one place, their channels' stream queues: takes the matches queued on those
 * channels off the station queues they were on, and empties the station queues of the stream stations.
 */
export async function unplaceStreamStationMatches(
	trx: Transaction<DB>,
	tournamentId: number,
) {
	const queues = await findStreamStationQueues(trx, tournamentId);
	if (queues.length === 0) return;

	await trx
		.deleteFrom("TournamentMatchStation")
		.where(
			"TournamentMatchStation.stationId",
			"in",
			queues.map((queue) => queue.stationId),
		)
		.execute();

	const matchIds = queues.flatMap((queue) => queue.matchIds);
	if (matchIds.length === 0) return;

	await trx
		.deleteFrom("TournamentMatchStation")
		.where("TournamentMatchStation.matchId", "in", matchIds)
		.execute();
}

/** Whether the match is queued on a stream station, see {@link findStreamStationQueues}. */
export async function isOnStreamStation(trx: Transaction<DB>, matchId: number) {
	const entry = await trx
		.selectFrom("TournamentStreamQueueEntry")
		.select("TournamentStreamQueueEntry.tournamentId")
		.where("TournamentStreamQueueEntry.matchId", "=", matchId)
		.executeTakeFirst();
	if (!entry) return false;

	return (await findStreamStationQueues(trx, entry.tournamentId)).some(
		(queue) => queue.matchIds.includes(matchId),
	);
}

/**
 * The queue of each stream station of the tournament: the matches of its channel's stream queue, the on-stream one
 * first. A match that no longer has the teams it was queued for is left out (its entry is flagged, see `StreamQueue`):
 * it is played on another station.
 */
export async function findStreamStationQueues(
	trx: Kysely<DB>,
	tournamentId: number,
) {
	const streamStations = await findStreamStations(trx, tournamentId);
	if (streamStations.length === 0) return [];

	const entries = await trx
		.selectFrom("TournamentStreamQueueEntry")
		.innerJoin(
			"TournamentMatch",
			"TournamentMatch.id",
			"TournamentStreamQueueEntry.matchId",
		)
		.select([
			"TournamentMatch.id as matchId",
			"TournamentMatch.opponentOne",
			"TournamentMatch.opponentTwo",
			"TournamentStreamQueueEntry.platform",
			"TournamentStreamQueueEntry.account",
			"TournamentStreamQueueEntry.bracketIdx",
			"TournamentStreamQueueEntry.roundNumber",
			"TournamentStreamQueueEntry.teamOneId",
			"TournamentStreamQueueEntry.teamTwoId",
		])
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.orderBy("TournamentStreamQueueEntry.isOnStream", "desc")
		.orderBy("TournamentStreamQueueEntry.position", "asc")
		.orderBy("TournamentStreamQueueEntry.id", "asc")
		.execute();
	const hasQueuedTeams = (entry: (typeof entries)[number]) => {
		const pair = StreamQueue.pairOf(entry);

		return (
			!pair ||
			StreamQueue.isSamePair(pair, [
				entry.opponentOne?.id ?? null,
				entry.opponentTwo?.id ?? null,
			])
		);
	};

	return streamStations.map((station) => ({
		stationId: station.id,
		matchIds: entries
			.filter(
				(entry) =>
					LiveStream.isSameAccount(entry, station.castAccount) &&
					hasQueuedTeams(entry),
			)
			.map((entry) => entry.matchId),
	}));
}

async function findStreamStations(trx: Kysely<DB>, tournamentId: number) {
	return (
		await trx
			.selectFrom("TournamentStation")
			.select(["TournamentStation.id", "TournamentStation.castAccount"])
			.where("TournamentStation.tournamentId", "=", tournamentId)
			.where("TournamentStation.castAccount", "is not", null)
			.execute()
	).flatMap((station) =>
		station.castAccount
			? [{ id: station.id, castAccount: station.castAccount }]
			: [],
	);
}

async function renumber(trx: Transaction<DB>, orderedIds: number[]) {
	for (const [position, id] of orderedIds.entries()) {
		await trx
			.updateTable("TournamentStreamQueueEntry")
			.set({ position: position + 1 })
			.where("TournamentStreamQueueEntry.id", "=", id)
			.execute();
	}
}

/**
 * Links the bracket's pairs without a match to the just created matches of the same round number and two teams (of
 * `roundId` only, when given) and holds them: they were queued before the matches were playable. No holds in a LAN.
 */
export async function resolvePairs(
	{
		tournamentId,
		bracketIdx,
		stageId,
		roundId,
		isLan,
	}: {
		tournamentId: number;
		bracketIdx: number;
		stageId: number;
		roundId?: number;
		isLan: boolean;
	},
	trx: Transaction<DB>,
) {
	const pairEntries = await trx
		.selectFrom("TournamentStreamQueueEntry")
		.select([
			"TournamentStreamQueueEntry.id",
			"TournamentStreamQueueEntry.bracketIdx",
			"TournamentStreamQueueEntry.roundNumber",
			"TournamentStreamQueueEntry.teamOneId",
			"TournamentStreamQueueEntry.teamTwoId",
		])
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.where("TournamentStreamQueueEntry.bracketIdx", "=", bracketIdx)
		.where("TournamentStreamQueueEntry.matchId", "is", null)
		.orderBy("TournamentStreamQueueEntry.id", "asc")
		.execute();
	if (pairEntries.length === 0) return;

	let matchesQuery = trx
		.selectFrom("TournamentMatch")
		.innerJoin(
			"TournamentRound",
			"TournamentRound.id",
			"TournamentMatch.roundId",
		)
		.select([
			"TournamentMatch.id",
			"TournamentMatch.opponentOne",
			"TournamentMatch.opponentTwo",
			"TournamentRound.number as roundNumber",
		])
		.where("TournamentMatch.stageId", "=", stageId)
		.orderBy("TournamentMatch.id", "asc");
	if (roundId !== undefined) {
		matchesQuery = matchesQuery.where("TournamentMatch.roundId", "=", roundId);
	}
	const matches = await matchesQuery.execute();

	// a match is in at most one queue: a second entry of the same pair stays a pair (and shows as flagged)
	const linkedMatchIds = new Set<number>();
	for (const entry of pairEntries) {
		const pair = StreamQueue.pairOf(entry);
		if (!pair) continue;

		const match = matches.find(
			(candidate) =>
				!linkedMatchIds.has(candidate.id) &&
				candidate.roundNumber === pair.roundNumber &&
				StreamQueue.isSamePair(pair, [
					candidate.opponentOne?.id ?? null,
					candidate.opponentTwo?.id ?? null,
				]),
		);
		if (!match) continue;

		linkedMatchIds.add(match.id);
		await trx
			.updateTable("TournamentStreamQueueEntry")
			.set({ matchId: match.id, isHeld: toDBBoolean(!isLan) })
			.where("TournamentStreamQueueEntry.id", "=", entry.id)
			.execute();
	}
}

/**
 * Takes the entries of the stage's matches (of `roundId` only, when given) off stream and clears their holds, before
 * the matches are deleted: an entry outlives its match as a pair, queued again once the match is recreated.
 */
export async function detachFromMatches(
	{ stageId, roundId }: { stageId: number; roundId?: number },
	trx: Transaction<DB>,
) {
	await trx
		.updateTable("TournamentStreamQueueEntry")
		.set({ isOnStream: 0, isHeld: 0 })
		.where("TournamentStreamQueueEntry.matchId", "in", (eb) => {
			const matchIds = eb
				.selectFrom("TournamentMatch")
				.select("TournamentMatch.id")
				.where("TournamentMatch.stageId", "=", stageId);

			return roundId === undefined
				? matchIds
				: matchIds.where("TournamentMatch.roundId", "=", roundId);
		})
		.execute();
}

/** Removes the entry from its queue, releasing its match if it was held. */
export function deleteById(id: number) {
	return db.transaction().execute((trx) => deleteInTransaction(trx, [id]));
}

/** Removes the entries from their queues, releasing their matches if held. */
export async function deleteInTransaction(
	trx: Transaction<DB>,
	entryIds: number[],
) {
	if (entryIds.length === 0) return;

	await releaseHeld(trx, entryIds);
	await trx
		.deleteFrom("TournamentStreamQueueEntry")
		.where("TournamentStreamQueueEntry.id", "in", entryIds)
		.execute();
}

/**
 * Empties the queues of the tournament, for when it is finalized and nothing is left to put on stream. The on-stream
 * entries stay: the channels' broadcasts keep featuring their last match.
 */
export async function deleteQueuedByTournamentId(
	tournamentId: number,
	trx: Kysely<DB> | Transaction<DB>,
) {
	await trx
		.deleteFrom("TournamentStreamQueueEntry")
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.where("TournamentStreamQueueEntry.isOnStream", "=", 0)
		.execute();
}

/**
 * Removes the entries of every channel of the tournament but the given ones, releasing their held matches, and unlinks
 * the stations linked to those channels.
 */
export async function removeOtherChannels(
	{
		tournamentId,
		channels,
	}: { tournamentId: number; channels: StreamAccount[] },
	trx: Transaction<DB>,
) {
	const keptKeys = new Set(channels.map(LiveStream.key));
	const entries = await trx
		.selectFrom("TournamentStreamQueueEntry")
		.select([
			"TournamentStreamQueueEntry.id",
			"TournamentStreamQueueEntry.platform",
			"TournamentStreamQueueEntry.account",
		])
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.execute();
	const removedIds = entries
		.filter((entry) => !keptKeys.has(LiveStream.key(entry)))
		.map((entry) => entry.id);
	await deleteInTransaction(trx, removedIds);

	for (const station of await findStreamStations(trx, tournamentId)) {
		if (keptKeys.has(LiveStream.key(station.castAccount))) continue;

		await trx
			.updateTable("TournamentStation")
			.set({ castAccount: null })
			.where("TournamentStation.id", "=", station.id)
			.execute();
	}
}

/** Swaps the entry with its neighbour in the queue's order, the on-stream entry staying where it is. */
export function moveById({
	id,
	direction,
}: {
	id: number;
	direction: "UP" | "DOWN";
}) {
	return db.transaction().execute(async (trx) => {
		const entry = await trx
			.selectFrom("TournamentStreamQueueEntry")
			.select([
				"TournamentStreamQueueEntry.tournamentId",
				"TournamentStreamQueueEntry.platform",
				"TournamentStreamQueueEntry.account",
			])
			.where("TournamentStreamQueueEntry.id", "=", id)
			.executeTakeFirst();
		if (!entry) return;

		const queuedIds = (
			await trx
				.selectFrom("TournamentStreamQueueEntry")
				.select("TournamentStreamQueueEntry.id")
				.where(
					"TournamentStreamQueueEntry.tournamentId",
					"=",
					entry.tournamentId,
				)
				.where("TournamentStreamQueueEntry.platform", "=", entry.platform)
				.where("TournamentStreamQueueEntry.account", "=", entry.account)
				.where("TournamentStreamQueueEntry.isOnStream", "=", 0)
				.orderBy("TournamentStreamQueueEntry.position", "asc")
				.orderBy("TournamentStreamQueueEntry.id", "asc")
				.execute()
		).map((row) => row.id);

		const index = queuedIds.indexOf(id);
		const swapIndex = direction === "UP" ? index - 1 : index + 1;
		if (index === -1 || swapIndex < 0 || swapIndex >= queuedIds.length) return;

		[queuedIds[index], queuedIds[swapIndex]] = [
			queuedIds[swapIndex],
			queuedIds[index],
		];

		await renumber(trx, queuedIds);
	});
}

/**
 * Makes the entry its channel's on-stream match. The one on stream before it is removed, or with `requeuePrevious`
 * put back in front of the queue (a stream station moving on from a match that can't be played yet). Releases the
 * match if held and appends it to the tournament's cast history.
 */
export function putOnStreamById(
	id: number,
	{ requeuePrevious = false }: { requeuePrevious?: boolean } = {},
) {
	return db.transaction().execute(async (trx) => {
		const entry = await trx
			.selectFrom("TournamentStreamQueueEntry")
			.select([
				"TournamentStreamQueueEntry.tournamentId",
				"TournamentStreamQueueEntry.platform",
				"TournamentStreamQueueEntry.account",
				"TournamentStreamQueueEntry.matchId",
			])
			.where("TournamentStreamQueueEntry.id", "=", id)
			.executeTakeFirst();
		if (!entry?.matchId) return;

		if (requeuePrevious) {
			const first = await trx
				.selectFrom("TournamentStreamQueueEntry")
				.select(({ fn }) =>
					fn.min("TournamentStreamQueueEntry.position").as("position"),
				)
				.where(
					"TournamentStreamQueueEntry.tournamentId",
					"=",
					entry.tournamentId,
				)
				.where("TournamentStreamQueueEntry.platform", "=", entry.platform)
				.where("TournamentStreamQueueEntry.account", "=", entry.account)
				.executeTakeFirst();
			await trx
				.updateTable("TournamentStreamQueueEntry")
				.set({ isOnStream: 0, position: (first?.position ?? 0) - 1 })
				.where(
					"TournamentStreamQueueEntry.tournamentId",
					"=",
					entry.tournamentId,
				)
				.where("TournamentStreamQueueEntry.platform", "=", entry.platform)
				.where("TournamentStreamQueueEntry.account", "=", entry.account)
				.where("TournamentStreamQueueEntry.isOnStream", "=", 1)
				.where("TournamentStreamQueueEntry.id", "!=", id)
				.execute();
		} else {
			await trx
				.deleteFrom("TournamentStreamQueueEntry")
				.where(
					"TournamentStreamQueueEntry.tournamentId",
					"=",
					entry.tournamentId,
				)
				.where("TournamentStreamQueueEntry.platform", "=", entry.platform)
				.where("TournamentStreamQueueEntry.account", "=", entry.account)
				.where("TournamentStreamQueueEntry.isOnStream", "=", 1)
				.where("TournamentStreamQueueEntry.id", "!=", id)
				.execute();
		}

		await releaseHeld(trx, [id]);
		await trx
			.updateTable("TournamentStreamQueueEntry")
			.set({ isOnStream: 1 })
			.where("TournamentStreamQueueEntry.id", "=", id)
			.execute();

		const { castedMatchesInfo } = await trx
			.selectFrom("Tournament")
			.select("Tournament.castedMatchesInfo")
			.where("Tournament.id", "=", entry.tournamentId)
			.executeTakeFirstOrThrow();
		await trx
			.updateTable("Tournament")
			.set({
				castedMatchesInfo: JSON.stringify(
					StreamQueue.historyWith(castedMatchesInfo, {
						matchId: entry.matchId,
						channel: entry,
						timestamp: databaseTimestampNow(),
					}),
				),
			})
			.where("Tournament.id", "=", entry.tournamentId)
			.execute();
	});
}

/** Lets the teams of a held entry's match play it, the entry staying in its queue. */
export function releaseById(id: number) {
	return db.transaction().execute((trx) => releaseHeld(trx, [id]));
}

/**
 * Clears the hold of the held ones among the entries and restarts their matches' `startedAt`: it drives the match
 * deadline, which must not have run while held (only if it was ever set, and the match wasn't played while held).
 */
async function releaseHeld(trx: Transaction<DB>, entryIds: number[]) {
	const heldMatchIds = (
		await trx
			.selectFrom("TournamentStreamQueueEntry")
			.select("TournamentStreamQueueEntry.matchId")
			.where("TournamentStreamQueueEntry.id", "in", entryIds)
			.where("TournamentStreamQueueEntry.isHeld", "=", 1)
			.execute()
	).flatMap((row) => (row.matchId === null ? [] : [row.matchId]));

	await trx
		.updateTable("TournamentStreamQueueEntry")
		.set({ isHeld: 0 })
		.where("TournamentStreamQueueEntry.id", "in", entryIds)
		.execute();

	if (heldMatchIds.length === 0) return;

	await trx
		.updateTable("TournamentMatch")
		.set({ startedAt: databaseTimestampNow() })
		.where("TournamentMatch.id", "in", heldMatchIds)
		.where("TournamentMatch.startedAt", "is not", null)
		.where("TournamentMatch.winnerSide", "is", null)
		.where((eb) =>
			eb.not(
				eb.exists(
					eb
						.selectFrom("TournamentMatchGameResult")
						.select("TournamentMatchGameResult.id")
						.whereRef(
							"TournamentMatchGameResult.matchId",
							"=",
							"TournamentMatch.id",
						),
				),
			),
		)
		.execute();
}
