import { addDays } from "date-fns";
import {
	sql as kyselySql,
	type NotNull,
	type SelectQueryBuilder,
	type Transaction,
} from "kysely";
import { db } from "~/db/sql";
import type { DB, DBBoolean } from "~/db/tables";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { avoidsScreen } from "~/utils/kysely.server";
import { matchStatuses } from "./core/engine/status";
import type {
	BracketData,
	EngineResult,
	GeneratedRound,
	MatchData,
	ParticipantResult,
} from "./core/engine/types";

const CHAT_ROOM_LIFESPAN_DAYS = 7;
// scheduled league sets can be postponed to the end of the season, so their rooms live until the set is decided
const LEAGUE_CHAT_ROOM_LIFESPAN_DAYS = 60;

const opponentOneId = kyselySql<
	number | null
>`"TournamentMatch"."opponentOne" ->> '$.id'`;
const opponentTwoId = kyselySql<
	number | null
>`"TournamentMatch"."opponentTwo" ->> '$.id'`;

/**
 * Full BracketData of all stages, with score/totalKos aggregated over TournamentMatchGameResult.
 * Also called inside write transactions: propagation needs fresh rows, not the cached Tournament.
 */
export async function findByTournamentId(
	tournamentId: number,
	trx?: Transaction<DB>,
): Promise<BracketData> {
	const executor = trx ?? db;

	// an IN list is walked in key order, so the (stageId) indexes also give the (stageId, id) order without a sort
	const stageIds = executor
		.selectFrom("TournamentStage")
		.select("TournamentStage.id")
		.where("TournamentStage.tournamentId", "=", tournamentId);

	const stage = await executor
		.selectFrom("TournamentStage")
		.select(["id", "name", "type", "settings", "number", "createdAt"])
		.where("tournamentId", "=", tournamentId)
		.orderBy("id", "asc")
		.execute();

	const group = await executor
		.selectFrom("TournamentGroup")
		.select(["id", "stageId", "number"])
		.where("stageId", "in", stageIds)
		.orderBy("stageId", "asc")
		.orderBy("id", "asc")
		.execute();

	const round = await executor
		.selectFrom("TournamentRound")
		.select([
			"id",
			"stageId",
			"groupId",
			"section",
			"number",
			"maps",
			"isPlayableAt",
		])
		.where("stageId", "in", stageIds)
		.orderBy("stageId", "asc")
		.orderBy("id", "asc")
		.execute();

	const matchRows = await executor
		.selectFrom("TournamentMatch")
		.select([
			"id",
			"stageId",
			"groupId",
			"roundId",
			"number",
			"startedAt",
			"scheduledAt",
			"winnerSide",
			"opponentOne",
			"opponentTwo",
		])
		.where("stageId", "in", stageIds)
		.orderBy("stageId", "asc")
		.orderBy("id", "asc")
		.execute();

	const koCountByMatchIdAndTeamId = await findKoCounts(stageIds, executor);
	const withTotalKos = (
		matchId: number,
		opponent: ParticipantResult | null,
	): ParticipantResult | null => {
		if (!opponent) return null;

		const totalKos =
			opponent.id === null
				? 0
				: (koCountByMatchIdAndTeamId.get(matchId)?.get(opponent.id) ?? 0);

		// freshly parsed per read, so setting it in place is safe
		opponent.totalKos = totalKos;
		return opponent;
	};

	const match = matchRows.map(
		(row): MatchData => ({
			id: row.id,
			stageId: row.stageId,
			groupId: row.groupId,
			roundId: row.roundId,
			number: row.number,
			startedAt: row.startedAt,
			scheduledAt: row.scheduledAt,
			winnerSide: row.winnerSide,
			// totalKos is never persisted, it is aggregated fresh from the game results
			opponent1: withTotalKos(row.id, row.opponentOne),
			opponent2: withTotalKos(row.id, row.opponentTwo),
		}),
	);

	return { stage, group, round, match };
}

/** KO wins per match and team, in one grouped pass instead of a correlated count per opponent. */
async function findKoCounts(
	stageIds: SelectQueryBuilder<DB, "TournamentStage", { id: number }>,
	executor: Transaction<DB> | typeof db,
) {
	const rows = await executor
		.selectFrom("TournamentMatchGameResult")
		.select(({ fn }) => [
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.winnerTeamId",
			fn.countAll<number>().as("koCount"),
		])
		.where("TournamentMatchGameResult.ko", "=", 1)
		.where(
			"TournamentMatchGameResult.matchId",
			"in",
			executor
				.selectFrom("TournamentMatch")
				.select("TournamentMatch.id")
				.where("TournamentMatch.stageId", "in", stageIds),
		)
		.groupBy([
			"TournamentMatchGameResult.matchId",
			"TournamentMatchGameResult.winnerTeamId",
		])
		.execute();

	const result = new Map<number, Map<number, number>>();
	for (const row of rows) {
		let byTeamId = result.get(row.matchId);
		if (!byTeamId) {
			byTeamId = new Map();
			result.set(row.matchId, byTeamId);
		}
		byTeamId.set(row.winnerTeamId, row.koCount);
	}

	return result;
}

/**
 * Persists Engine.create output, translating local ids to row ids. Stage number follows the existing stages. The
 * bracket's stream queue pairs are resolved to the created matches.
 */
export function insertBracket(args: {
	tournamentId: number;
	/** Index of the bracket in the progression. */
	bracketIdx: number;
	name: string;
	bracket: BracketData;
	/** League rounds are all playable from the start, so their chat rooms live longer unless the stage is real-time. */
	isLeague: boolean;
	isLan: boolean;
}): Promise<{ stageId: number }> {
	const stageInput = args.bracket.stage[0];
	if (!stageInput) throw new Error("Bracket has no stage");
	const hasScheduling = args.isLeague && !stageInput.settings.isRealtime;

	return db.transaction().execute(async (trx) => {
		const stage = await trx
			.insertInto("TournamentStage")
			.values({
				tournamentId: args.tournamentId,
				name: args.name,
				type: stageInput.type,
				settings: JSON.stringify(stageInput.settings),
				number: kyselySql<number>`(select coalesce(max("number"), 0) + 1 from "TournamentStage" where "tournamentId" = ${args.tournamentId})`,
			})
			.returning(["id"])
			.executeTakeFirstOrThrow();

		// no team can join once a bracket has started, so none is looking for members anymore
		await trx
			.updateTable("TournamentTeam")
			.set({ isLooking: 0 })
			.where("tournamentId", "=", args.tournamentId)
			.execute();

		if (
			args.bracket.group.length === 0 ||
			args.bracket.round.length === 0 ||
			args.bracket.match.length === 0
		) {
			throw new Error("Bracket is missing groups, rounds or matches");
		}

		const insertedGroups = await trx
			.insertInto("TournamentGroup")
			.values(
				args.bracket.group.map((group) => ({
					stageId: stage.id,
					number: group.number,
				})),
			)
			.returning(["id"])
			.execute();

		const groupIdMapping = zipInsertedIds(args.bracket.group, insertedGroups);

		if (args.bracket.round.some((round) => !round.maps)) {
			throw new Error("Round is missing maps");
		}

		const insertedRounds = await trx
			.insertInto("TournamentRound")
			.values(
				args.bracket.round.map((round) => ({
					stageId: stage.id,
					groupId: groupIdMapping.get(round.groupId)!,
					section: round.section,
					number: round.number,
					maps: JSON.stringify(round.maps),
					isPlayableAt: round.isPlayableAt ?? null,
				})),
			)
			.returning(["id"])
			.execute();

		const roundIdMapping = zipInsertedIds(args.bracket.round, insertedRounds);

		const statuses = matchStatuses(args.bracket);

		// only playable matches get a chat room now, the rest as they start (see syncStartedAt).
		// A league's rounds are independent so every match is playable right away
		const startedMatches = args.bracket.match.filter(
			(match) => statuses.get(match.id) === "STARTED",
		);
		const startedChatRoomIds = await insertMatchChatRooms(
			{ count: startedMatches.length, hasScheduling },
			trx,
		);
		const chatRoomIdByMatchId = new Map(
			startedMatches.map((match, i) => [match.id, startedChatRoomIds[i]]),
		);

		const insertedMatches = await trx
			.insertInto("TournamentMatch")
			.values(
				args.bracket.match.map((match) => ({
					stageId: stage.id,
					groupId: groupIdMapping.get(match.groupId)!,
					roundId: roundIdMapping.get(match.roundId)!,
					number: match.number,
					opponentOne: serializeOpponent(match.opponent1),
					opponentTwo: serializeOpponent(match.opponent2),
					winnerSide: match.winnerSide,
					chatRoomId: chatRoomIdByMatchId.get(match.id) ?? null,
					startedAt:
						statuses.get(match.id) === "STARTED"
							? databaseTimestampNow()
							: null,
				})),
			)
			.returning(["id", "startedAt"])
			.execute();

		await decideNoScreen(idsOfStarted(insertedMatches), trx);

		await TournamentStreamQueueRepository.resolvePairs(
			{
				tournamentId: args.tournamentId,
				bracketIdx: args.bracketIdx,
				stageId: stage.id,
				isLan: args.isLan,
			},
			trx,
		);

		return { stageId: stage.id };
	});
}

/**
 * UPDATEs the changed matches' opponents and syncs startedAt with the implied statuses. Called inside
 * the caller's transaction with the bracket data the operation was computed from.
 *
 * @returns ids of the chat rooms whose inactive flag changed, to notify participants of after commit
 */
export async function applyMatchChanges(
	args: {
		previousData: BracketData;
		result: EngineResult;
		/** League rounds are all playable from the start, so their chat rooms live longer unless the stage is real-time. */
		isLeague: boolean;
	},
	trx: Transaction<DB>,
): Promise<number[]> {
	for (const match of args.result.changedMatches) {
		await trx
			.updateTable("TournamentMatch")
			.set({
				opponentOne: serializeOpponent(match.opponent1),
				opponentTwo: serializeOpponent(match.opponent2),
				winnerSide: match.winnerSide,
			})
			.where("id", "=", match.id)
			.execute();
	}

	await syncStartedAt(
		{
			previousData: args.previousData,
			data: args.result.data,
			isLeague: args.isLeague,
		},
		trx,
	);

	await syncNoScreen(
		{ previousData: args.previousData, data: args.result.data },
		trx,
	);

	await clearToRequestsOfMatchesWaitingAgain(
		{ previousData: args.previousData, data: args.result.data },
		trx,
	);

	return syncChatRoomInactive(
		{
			previousData: args.previousData,
			data: args.result.data,
			isLeague: args.isLeague,
		},
		trx,
	);
}

/**
 * A match starts when it stops being pending, possibly as a side effect of another match's result.
 * Already started matches keep their timestamp, one going back to pending loses it.
 */
async function syncStartedAt(
	args: { previousData: BracketData; data: BracketData; isLeague: boolean },
	trx: Transaction<DB>,
): Promise<void> {
	const { previousData, data } = args;
	const previousStatuses = matchStatuses(previousData);
	const statuses = matchStatuses(data);
	const scheduledMatchIds = matchIdsWithScheduling(data, args.isLeague);

	const wasPending = (matchId: number) =>
		previousStatuses.get(matchId) === "PENDING";
	const isPending = (matchId: number) => statuses.get(matchId) === "PENDING";

	const startedMatchIds = data.match
		.filter(
			(match) =>
				wasPending(match.id) && !isPending(match.id) && !match.startedAt,
		)
		.map((match) => match.id);

	const pendingMatchIds = data.match
		.filter(
			(match) =>
				!wasPending(match.id) && isPending(match.id) && match.startedAt,
		)
		.map((match) => match.id);

	if (startedMatchIds.length > 0) {
		await trx
			.updateTable("TournamentMatch")
			.set({ startedAt: databaseTimestampNow() })
			.where("id", "in", startedMatchIds)
			.execute();

		// a match reverted to pending keeps its room, so only fill the gaps
		const roomlessMatches = await trx
			.selectFrom("TournamentMatch")
			.select(["TournamentMatch.id"])
			.where("TournamentMatch.id", "in", startedMatchIds)
			.where("TournamentMatch.chatRoomId", "is", null)
			.execute();
		for (const hasScheduling of [true, false]) {
			const matches = roomlessMatches.filter(
				(match) => scheduledMatchIds.has(match.id) === hasScheduling,
			);
			const chatRoomIds = await insertMatchChatRooms(
				{ count: matches.length, hasScheduling },
				trx,
			);
			for (const [i, match] of matches.entries()) {
				await trx
					.updateTable("TournamentMatch")
					.set({ chatRoomId: chatRoomIds[i] })
					.where("TournamentMatch.id", "=", match.id)
					.execute();
			}
		}
	}

	if (pendingMatchIds.length > 0) {
		await trx
			.updateTable("TournamentMatch")
			.set({ startedAt: null })
			.where("id", "in", pendingMatchIds)
			.execute();
	}
}

/** A match back to waiting for a team (a previous match reopened) is no longer the teams' match, so neither is its TO request. */
async function clearToRequestsOfMatchesWaitingAgain(
	{ previousData, data }: { previousData: BracketData; data: BracketData },
	trx: Transaction<DB>,
) {
	const previousStatuses = matchStatuses(previousData);
	const statuses = matchStatuses(data);

	await TournamentMatchRepository.clearOpenToRequestsByMatchIds(
		data.match
			.filter(
				(match) =>
					previousStatuses.get(match.id) !== "PENDING" &&
					statuses.get(match.id) === "PENDING",
			)
			.map((match) => match.id),
		trx,
	);
}

/**
 * Completing marks the chat room inactive, losing the winner again (reopen, undone final game) reactivates it.
 * A scheduled league set's long room lifespan is cut short on completion and restored on reopen.
 *
 * @returns ids of the rewritten chat rooms
 */
async function syncChatRoomInactive(
	{
		previousData,
		data,
		isLeague,
	}: { previousData: BracketData; data: BracketData; isLeague: boolean },
	trx: Transaction<DB>,
): Promise<number[]> {
	const previousStatuses = matchStatuses(previousData);
	const statuses = matchStatuses(data);

	const wasCompleted = (matchId: number) =>
		previousStatuses.get(matchId) === "COMPLETED";
	const isCompleted = (matchId: number) =>
		statuses.get(matchId) === "COMPLETED";

	const completedMatchIds = data.match
		.filter((match) => !wasCompleted(match.id) && isCompleted(match.id))
		.map((match) => match.id);
	const reopenedMatchIds = data.match
		.filter((match) => wasCompleted(match.id) && !isCompleted(match.id))
		.map((match) => match.id);

	const completedChatRoomIds = await updateMatchChatRoomsInactive(
		completedMatchIds,
		true,
		trx,
	);
	const reopenedChatRoomIds = await updateMatchChatRoomsInactive(
		reopenedMatchIds,
		false,
		trx,
	);

	const scheduledMatchIds = matchIdsWithScheduling(data, isLeague);
	if (scheduledMatchIds.size > 0) {
		const hasScheduling = (matchId: number) => scheduledMatchIds.has(matchId);

		await ChatRepository.updateRoomsExpiresAt(
			await matchChatRoomIds(completedMatchIds.filter(hasScheduling), trx),
			addDays(new Date(), CHAT_ROOM_LIFESPAN_DAYS),
			trx,
		);
		await ChatRepository.updateRoomsExpiresAt(
			await matchChatRoomIds(reopenedMatchIds.filter(hasScheduling), trx),
			addDays(new Date(), LEAGUE_CHAT_ROOM_LIFESPAN_DAYS),
			trx,
		);
	}

	return [...completedChatRoomIds, ...reopenedChatRoomIds];
}

async function updateMatchChatRoomsInactive(
	matchIds: number[],
	inactive: boolean,
	trx: Transaction<DB>,
): Promise<number[]> {
	const chatRoomIds = await matchChatRoomIds(matchIds, trx);
	await ChatRepository.updateRoomsInactive(chatRoomIds, inactive, trx);

	return chatRoomIds;
}

async function matchChatRoomIds(
	matchIds: number[],
	trx: Transaction<DB>,
): Promise<number[]> {
	if (matchIds.length === 0) return [];

	const matches = await trx
		.selectFrom("TournamentMatch")
		.select(["TournamentMatch.chatRoomId"])
		.where("TournamentMatch.id", "in", matchIds)
		.where("TournamentMatch.chatRoomId", "is not", null)
		.$narrowType<{ chatRoomId: NotNull }>()
		.execute();

	return matches.map((match) => match.chatRoomId);
}

/** Matches whose sets the teams schedule, i.e. a league's matches outside its real-time stages. */
function matchIdsWithScheduling(data: BracketData, isLeague: boolean) {
	if (!isLeague) return new Set<number>();

	const scheduledStageIds = new Set(
		data.stage
			.filter((stage) => !stage.settings.isRealtime)
			.map((stage) => stage.id),
	);

	return new Set(
		data.match
			.filter((match) => scheduledStageIds.has(match.stageId))
			.map((match) => match.id),
	);
}

/** INSERTs a generated round's matches (swiss advance), resolving the bracket's stream queue pairs to them. */
export async function insertRoundMatches(
	args: {
		tournamentId: number;
		/** Index of the bracket in the progression. */
		bracketIdx: number;
		stageId: number;
		round: GeneratedRound;
		/** The teams schedule the sets (league), so their chat rooms live longer. */
		hasScheduling: boolean;
		isLan: boolean;
	},
	trx?: Transaction<DB>,
): Promise<void> {
	if (args.round.matches.length === 0) {
		throw new Error("No matches to insert");
	}

	if (!trx) {
		return db
			.transaction()
			.execute((newTrx) => insertRoundMatches(args, newTrx));
	}

	const playableMatches = args.round.matches.filter(hasBothOpponents);
	const chatRoomIds = await insertMatchChatRooms(
		{ count: playableMatches.length, hasScheduling: args.hasScheduling },
		trx,
	);
	const chatRoomIdByMatch = new Map(
		playableMatches.map((match, i) => [match, chatRoomIds[i]]),
	);

	const insertedMatches = await trx
		.insertInto("TournamentMatch")
		.values(
			args.round.matches.map((match) => ({
				stageId: args.stageId,
				groupId: args.round.groupId,
				roundId: args.round.roundId,
				number: match.number,
				opponentOne: serializeOpponent(match.opponent1),
				opponentTwo: serializeOpponent(match.opponent2),
				winnerSide: null,
				chatRoomId: chatRoomIdByMatch.get(match) ?? null,
				// swiss rounds are only generated once they can be played
				startedAt: hasBothOpponents(match) ? databaseTimestampNow() : null,
			})),
		)
		.returning(["id", "startedAt"])
		.execute();

	await decideNoScreen(idsOfStarted(insertedMatches), trx);

	await TournamentStreamQueueRepository.resolvePairs(
		{
			tournamentId: args.tournamentId,
			bracketIdx: args.bracketIdx,
			stageId: args.stageId,
			roundId: args.round.roundId,
			isLan: args.isLan,
		},
		trx,
	);
}

/** DELETEs a round's matches (swiss unadvance). */
export function deleteRoundMatches(args: {
	stageId: number;
	groupId: number;
	roundId: number;
}): Promise<void> {
	return db.transaction().execute(async (trx) => {
		await TournamentStreamQueueRepository.detachFromMatches(
			{ stageId: args.stageId, roundId: args.roundId },
			trx,
		);

		await trx
			.deleteFrom("TournamentMatch")
			.where("stageId", "=", args.stageId)
			.where("groupId", "=", args.groupId)
			.where("roundId", "=", args.roundId)
			.execute();
	});
}

/** Deletes the whole stage subtree (matches, rounds, groups, stage). */
export function resetBracket(tournamentStageId: number) {
	return db.transaction().execute(async (trx) => {
		await TournamentStreamQueueRepository.detachFromMatches(
			{ stageId: tournamentStageId },
			trx,
		);

		await trx
			.deleteFrom("TournamentMatch")
			.where("stageId", "=", tournamentStageId)
			.execute();

		await trx
			.deleteFrom("TournamentRound")
			.where("stageId", "=", tournamentStageId)
			.execute();

		await trx
			.deleteFrom("TournamentGroup")
			.where("stageId", "=", tournamentStageId)
			.execute();

		await trx
			.deleteFrom("TournamentStage")
			.where("id", "=", tournamentStageId)
			.execute();
	});
}

/**
 * Decides the Splattercolor Screen ban of a match when it starts and again if a started one gets a different
 * opponent. One going back to pending forgets it. A roster change or a setting changed later leaves it as is.
 */
async function syncNoScreen(
	args: { previousData: BracketData; data: BracketData },
	trx: Transaction<DB>,
): Promise<void> {
	const previousStatuses = matchStatuses(args.previousData);
	const statuses = matchStatuses(args.data);
	const previousMatchById = new Map(
		args.previousData.match.map((match) => [match.id, match]),
	);

	const decidedMatchIds: number[] = [];
	const forgottenMatchIds: number[] = [];
	for (const match of args.data.match) {
		const previousMatch = previousMatchById.get(match.id);
		const wasPending =
			!previousMatch || previousStatuses.get(match.id) === "PENDING";

		if (statuses.get(match.id) === "PENDING") {
			if (!wasPending) forgottenMatchIds.push(match.id);
			continue;
		}

		if (wasPending || !hasSameOpponents(previousMatch, match)) {
			decidedMatchIds.push(match.id);
		}
	}

	await decideNoScreen(decidedMatchIds, trx);

	if (forgottenMatchIds.length > 0) {
		await trx
			.updateTable("TournamentMatch")
			.set({ noScreen: null })
			.where("TournamentMatch.id", "in", forgottenMatchIds)
			.execute();
	}
}

/** Splattercolor Screen is banned in the match when a member of either team avoids it. Matches missing an opponent are skipped. */
async function decideNoScreen(matchIds: number[], trx: Transaction<DB>) {
	if (matchIds.length === 0) return;

	await trx
		.updateTable("TournamentMatch")
		.set((eb) => ({
			noScreen: eb
				.exists(
					eb
						.selectFrom("TournamentTeamMember")
						.innerJoin("User", "User.id", "TournamentTeamMember.userId")
						.select("TournamentTeamMember.userId")
						.where("TournamentTeamMember.tournamentTeamId", "in", [
							opponentOneId,
							opponentTwoId,
						])
						.where(avoidsScreen(), "=", 1),
				)
				.$castTo<DBBoolean>(),
		}))
		.where("TournamentMatch.id", "in", matchIds)
		.where(opponentOneId, "is not", null)
		.where(opponentTwoId, "is not", null)
		.execute();
}

function idsOfStarted(
	matches: Array<{ id: number; startedAt: number | null }>,
) {
	return matches
		.filter((match) => match.startedAt !== null)
		.map((match) => match.id);
}

function hasSameOpponents(a: MatchData, b: MatchData) {
	return (
		a.opponent1?.id === b.opponent1?.id && a.opponent2?.id === b.opponent2?.id
	);
}

/** Opponents are stored as JSON with the SQL-aggregated fields stripped (NULL for BYEs). */
function serializeOpponent(opponent: ParticipantResult | null): string | null {
	if (!opponent) return null;

	const { totalKos, ...persisted } = opponent;
	return JSON.stringify(persisted);
}

function insertMatchChatRooms(
	args: { count: number; hasScheduling: boolean },
	trx: Transaction<DB>,
) {
	return ChatRepository.insertRooms(
		{
			type: "TOURNAMENT_MATCH",
			expiresAt: addDays(
				new Date(),
				args.hasScheduling
					? LEAGUE_CHAT_ROOM_LIFESPAN_DAYS
					: CHAT_ROOM_LIFESPAN_DAYS,
			),
			count: args.count,
		},
		trx,
	);
}

function hasBothOpponents(match: GeneratedRound["matches"][number]) {
	return Boolean(match.opponent1?.id && match.opponent2?.id);
}

/** SQLite assigns ids in insertion order but RETURNING makes no ordering promise, so the ids are sorted first. */
function zipInsertedIds(
	sources: Array<{ id: number }>,
	inserted: Array<{ id: number }>,
) {
	const insertedIds = inserted.map((row) => row.id).sort((a, b) => a - b);

	return new Map(
		sources.map((source, i) => [source.id, insertedIds[i]] as const),
	);
}
