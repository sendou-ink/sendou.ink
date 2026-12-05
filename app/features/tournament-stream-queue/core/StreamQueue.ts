/**
 * The stream queues of a tournament's cast channels: per channel an ordered list of matches to put on stream, at most
 * one of them on stream now. An entry queued before its match was playable is held (its teams can't start) until it
 * is released. A match not created yet (its bracket hasn't started, or it is in the next swiss round) is queued as a
 * pair: its bracket and two teams, resolved to the match when it is created. An entry whose match is gone, lost a team
 * of its pair, was played off stream or won't be played (a bracket reset not needed) stays in the queue flagged until
 * someone removes it: flagged entries are skipped by Next match and not shown publicly.
 */
import type { CastedMatchesInfo } from "~/db/tables-json";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import type { MatchStatus } from "~/features/tournament-bracket/core/engine/status";

/** A stored entry of a channel's stream queue. */
export interface StreamQueueEntry extends StreamAccount {
	id: number;
	/** `null` for a pair not resolved to a match yet, or whose match was deleted. */
	matchId: number | null;
	/** With the round and the two teams: the pair the match was queued as, `null` when the teams weren't known. */
	bracketIdx: number | null;
	roundNumber: number | null;
	teamOneId: number | null;
	teamTwoId: number | null;
	isHeld: boolean;
	isOnStream: boolean;
}

/** The bracket, round and two teams a match was queued as. */
export interface StreamQueuePair {
	bracketIdx: number;
	/** Of the match's round in its bracket, so the same teams meeting in another round are another pair. */
	roundNumber: number;
	teamOneId: number;
	teamTwoId: number;
}

/**
 * - `NOT_STARTED`: a pair whose match isn't created yet. Whether the pair still happens is known only where the brackets
 *   are built, see `StreamQueueBoard`
 * - `WAITING_FOR_TEAMS`: a team is not known yet or still busy
 * - `HELD`: playable but held back for the stream
 * - `PLAYABLE`: the teams can start it
 * - `IN_PROGRESS`: a game has been reported
 * - `FINISHED`: the on-stream match has a winner
 * - `FLAGGED`: its match is gone, lost a team of its pair, was played off stream or won't be played (a bracket reset
 *   not needed)
 */
export type EntryStatus =
	| "NOT_STARTED"
	| "WAITING_FOR_TEAMS"
	| "HELD"
	| "PLAYABLE"
	| "IN_PROGRESS"
	| "FINISHED"
	| "FLAGGED";

export type StreamQueueEntryWithStatus = StreamQueueEntry & {
	status: EntryStatus;
};

/** Status of an entry from its match's state, `match` being `null` when the entry has no match of a started bracket. */
export function entryStatus({
	entry,
	match,
	isLan,
}: {
	entry: Pick<
		StreamQueueEntry,
		| "isHeld"
		| "isOnStream"
		| "bracketIdx"
		| "roundNumber"
		| "teamOneId"
		| "teamTwoId"
	>;
	match: {
		status: MatchStatus;
		hasScore: boolean;
		teamIds: [number | null, number | null];
		/** The match exists but is never played, see `Engine.unneededBracketResetMatchIds`. */
		willNotBePlayed?: boolean;
	} | null;
	isLan: boolean;
}): EntryStatus {
	const pair = pairOf(entry);
	if (!match) return pair ? "NOT_STARTED" : "FLAGGED";
	if (match.willNotBePlayed) return "FLAGGED";
	if (pair && !isSamePair(pair, match.teamIds)) return "FLAGGED";

	switch (match.status) {
		case "COMPLETED":
			return entry.isOnStream ? "FINISHED" : "FLAGGED";
		case "PENDING":
			return "WAITING_FOR_TEAMS";
		case "STARTED": {
			if (match.hasScore) return "IN_PROGRESS";
			return entry.isHeld && !isLan ? "HELD" : "PLAYABLE";
		}
	}
}

/** The pair the entry was queued as, `null` if its teams weren't known. */
export function pairOf(
	entry: Pick<
		StreamQueueEntry,
		"bracketIdx" | "roundNumber" | "teamOneId" | "teamTwoId"
	>,
): StreamQueuePair | null {
	const { bracketIdx, roundNumber, teamOneId, teamTwoId } = entry;
	if (
		bracketIdx === null ||
		roundNumber === null ||
		teamOneId === null ||
		teamTwoId === null
	) {
		return null;
	}

	return { bracketIdx, roundNumber, teamOneId, teamTwoId };
}

/** Key of the pair (bracket, round and teams), the same for its teams in either order. */
export function pairKey(pair: StreamQueuePair) {
	const [lower, higher] = [pair.teamOneId, pair.teamTwoId].toSorted(
		(a, b) => a - b,
	);

	return `${pair.bracketIdx}:${pair.roundNumber}:${lower}-${higher}`;
}

/** Whether the two teams are the pair's, in either order. */
export function isSamePair(
	pair: Pick<StreamQueuePair, "teamOneId" | "teamTwoId">,
	teamIds: [number | null, number | null],
) {
	const [one, two] = teamIds;

	return (
		(pair.teamOneId === one && pair.teamTwoId === two) ||
		(pair.teamOneId === two && pair.teamTwoId === one)
	);
}

/**
 * Whether the entry keeps its match's teams from starting it. A flagged entry never does: its match is played off
 * stream or by other teams than it was queued for.
 */
export function holdsMatch(entry: StreamQueueEntryWithStatus) {
	return entry.isHeld && entry.status !== "FLAGGED";
}

/** Whether a match queued now is held: it isn't playable yet (and holds don't exist in a LAN). */
export function isHeldWhenQueued({
	matchStatus,
	isLan,
}: {
	matchStatus: MatchStatus;
	isLan: boolean;
}) {
	return !isLan && matchStatus === "PENDING";
}

/** Entries of the channel's queue, in queue order. */
export function ofChannel<T extends StreamAccount>(
	entries: T[],
	channel: StreamAccount,
): T[] {
	return entries.filter((entry) => LiveStream.isSameAccount(entry, channel));
}

/** The entry Next match puts on stream: the channel's first entry after the on-stream one that has a match and isn't flagged. */
export function nextEntry<T extends StreamQueueEntryWithStatus>(
	channelEntries: T[],
): T | undefined {
	return channelEntries.find(
		(entry) =>
			!entry.isOnStream && entry.matchId !== null && entry.status !== "FLAGGED",
	);
}

/**
 * The entry a stream station playing the channel's queue is busy with: the on-stream one while its match can be
 * played, else the first queued one that can. Its teams have been called to the station, so it stays there until it
 * ends or is moved off on the stations board. `undefined` when no match of the queue can be played yet.
 */
export function stationEntry<T extends StreamQueueEntryWithStatus>(
	channelEntries: T[],
): T | undefined {
	return [
		...channelEntries.filter((entry) => entry.isOnStream),
		...channelEntries.filter((entry) => !entry.isOnStream),
	].find(
		(entry) => entry.status === "PLAYABLE" || entry.status === "IN_PROGRESS",
	);
}

/** Whether the entry is shown publicly as a match to be cast. */
export function isPublic(entry: StreamQueueEntryWithStatus) {
	return entry.matchId !== null && entry.status !== "FLAGGED";
}

/** Cast history with the match gone on stream on the channel appended, replacing an earlier entry of the same match. */
export function historyWith(
	current: CastedMatchesInfo | null,
	args: { matchId: number; channel: StreamAccount; timestamp: number },
): CastedMatchesInfo {
	const { matchId, channel, timestamp } = args;

	return {
		castedMatchHistory: (current?.castedMatchHistory ?? [])
			.filter((entry) => entry.matchId !== matchId)
			.concat([
				{
					platform: channel.platform,
					account: channel.account,
					matchId,
					timestamp,
				},
			]),
	};
}
