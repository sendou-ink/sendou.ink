/**
 * The stream queues of a tournament's cast channels: per channel an ordered list of matches to put on stream, at most
 * one of them on stream now. An entry queued before its match was playable is held (its teams can't start) until it
 * is released. An entry whose match is gone or was played off stream stays in the queue flagged until someone removes
 * it: flagged entries are skipped by Next match and not shown publicly.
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
	bracketIdx: number | null;
	teamOneId: number | null;
	teamTwoId: number | null;
	isHeld: boolean;
	isOnStream: boolean;
}

/**
 * - `WAITING_FOR_TEAMS`: a team is not known yet or still busy
 * - `HELD`: playable but held back for the stream
 * - `PLAYABLE`: the teams can start it
 * - `IN_PROGRESS`: a game has been reported
 * - `FINISHED`: the on-stream match has a winner
 * - `FLAGGED`: its match is gone or was played off stream
 */
export type EntryStatus =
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
	entry: Pick<StreamQueueEntry, "isHeld" | "isOnStream">;
	match: { status: MatchStatus; hasScore: boolean } | null;
	isLan: boolean;
}): EntryStatus {
	if (!match) return "FLAGGED";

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
