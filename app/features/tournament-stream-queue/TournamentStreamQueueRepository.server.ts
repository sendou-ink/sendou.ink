import type { Transaction } from "kysely";
import { db } from "~/db/sql";
import type { DB } from "~/db/tables";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import { databaseTimestampNow } from "~/utils/dates";
import { toDBBoolean } from "~/utils/sql";
import * as StreamQueue from "./core/StreamQueue";

/**
 * Appends a match to the end of the channel's queue: an existing one by `matchId`, one not created yet by its `pair`
 * only. The pair of an existing match is stored too when its teams are known. Returns the new entry's id.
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

		return id;
	});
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

/** Removes the entry from its queue, releasing its match if it was held. */
export function deleteById(id: number) {
	return db.transaction().execute(async (trx) => {
		await releaseHeld(trx, [id]);
		await trx
			.deleteFrom("TournamentStreamQueueEntry")
			.where("TournamentStreamQueueEntry.id", "=", id)
			.execute();
	});
}

/** Removes the entries of every channel of the tournament but the given ones, releasing their held matches. */
export async function deleteAllOfOtherChannels(
	{
		tournamentId,
		channels,
	}: { tournamentId: number; channels: StreamAccount[] },
	trx: Transaction<DB>,
) {
	const keptKeys = new Set(
		channels.map((channel) => `${channel.platform}:${channel.account}`),
	);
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
		.filter((entry) => !keptKeys.has(`${entry.platform}:${entry.account}`))
		.map((entry) => entry.id);
	if (removedIds.length === 0) return;

	await releaseHeld(trx, removedIds);
	await trx
		.deleteFrom("TournamentStreamQueueEntry")
		.where("TournamentStreamQueueEntry.id", "in", removedIds)
		.execute();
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

		for (const [position, queuedId] of queuedIds.entries()) {
			await trx
				.updateTable("TournamentStreamQueueEntry")
				.set({ position: position + 1 })
				.where("TournamentStreamQueueEntry.id", "=", queuedId)
				.execute();
		}
	});
}

/**
 * Makes the entry its channel's on-stream match, removing the one on stream before it. Releases the match if held
 * and appends it to the tournament's cast history.
 */
export function putOnStreamById(id: number) {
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

		await trx
			.deleteFrom("TournamentStreamQueueEntry")
			.where("TournamentStreamQueueEntry.tournamentId", "=", entry.tournamentId)
			.where("TournamentStreamQueueEntry.platform", "=", entry.platform)
			.where("TournamentStreamQueueEntry.account", "=", entry.account)
			.where("TournamentStreamQueueEntry.isOnStream", "=", 1)
			.where("TournamentStreamQueueEntry.id", "!=", id)
			.execute();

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

/** Takes the channel's on-stream match off stream (and out of the queue), for when no match is left to put on. */
export function deleteOnStreamByChannel({
	tournamentId,
	channel,
}: {
	tournamentId: number;
	channel: StreamAccount;
}) {
	return db
		.deleteFrom("TournamentStreamQueueEntry")
		.where("TournamentStreamQueueEntry.tournamentId", "=", tournamentId)
		.where("TournamentStreamQueueEntry.platform", "=", channel.platform)
		.where("TournamentStreamQueueEntry.account", "=", channel.account)
		.where("TournamentStreamQueueEntry.isOnStream", "=", 1)
		.execute();
}

/** Lets the teams of a held entry's match play it, the entry staying in its queue. */
export function releaseById(id: number) {
	return db.transaction().execute((trx) => releaseHeld(trx, [id]));
}

/**
 * Clears the hold of the held ones among the entries and restarts their matches' `startedAt`: it drives the match
 * deadline, which must not have run while held (only if it was ever set).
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
		.execute();
}
