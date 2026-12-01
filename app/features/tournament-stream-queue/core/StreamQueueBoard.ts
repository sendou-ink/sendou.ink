/**
 * The stream page of a tournament: each cast channel's queue (the on-stream entry pinned first, then the rest in queue
 * order) and the ongoing and upcoming matches of the started brackets that are in no queue, in play order.
 */
import type { MatchStatus } from "~/features/tournament-bracket/core/engine/status";
import type { MatchData } from "~/features/tournament-bracket/core/engine/types";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as PlayOrder from "~/features/tournament-stations/core/PlayOrder";
import * as StationsBoard from "~/features/tournament-stations/core/StationsBoard";
import * as StreamQueue from "./StreamQueue";

/** A match as shown on the stream page. */
export interface StreamQueueMatch {
	id: number;
	/** E.g. "Winners Round 2.3", prefixed by the bracket name when the tournament has several brackets. */
	name: string;
	/** `null` while the team is not known yet. */
	teams: [StreamQueueTeam | null, StreamQueueTeam | null];
	/** Games won by each team so far. */
	score: [number, number];
}

interface StreamQueueTeam {
	id: number;
	name: string;
}

export interface StreamQueueBoardEntry {
	id: number;
	status: StreamQueue.EntryStatus;
	isHeld: boolean;
	/** `null` when the entry's match is gone. */
	match: StreamQueueMatch | null;
}

export interface StreamQueueBoardChannel {
	platform: StreamQueue.StreamQueueEntry["platform"];
	account: string;
	name: string;
	onStream: StreamQueueBoardEntry | null;
	/** The entries after the on-stream one, in queue order. */
	queue: StreamQueueBoardEntry[];
	/** Whether Next match has an entry to put on stream. */
	hasNext: boolean;
}

export interface StreamQueueUpcomingMatch extends StreamQueueMatch {
	status: Exclude<MatchStatus, "COMPLETED">;
}

/** Each cast channel's queue and the unfinished matches in no queue, in play order. */
export function build(tournament: Tournament): {
	channels: StreamQueueBoardChannel[];
	upcoming: StreamQueueUpcomingMatch[];
} {
	const matches = matchesById(tournament);
	const entries = tournament.ctx.streamQueue;
	const queuedMatchIds = new Set(entries.map((entry) => entry.matchId));
	const playOrder = PlayOrder.byMatchId(tournament);

	const toBoardEntry = (
		entry: StreamQueue.StreamQueueEntryWithStatus,
	): StreamQueueBoardEntry => ({
		id: entry.id,
		status: entry.status,
		isHeld: entry.isHeld && !tournament.isLan,
		match:
			entry.matchId !== null
				? (matches.get(entry.matchId)?.queueMatch ?? null)
				: null,
	});

	return {
		channels: (tournament.ctx.castAccounts ?? []).map((castAccount) => {
			const channelEntries = StreamQueue.ofChannel(entries, castAccount);
			const onStream = channelEntries.find((entry) => entry.isOnStream);

			return {
				platform: castAccount.platform,
				account: castAccount.account,
				name: castAccount.name,
				onStream: onStream ? toBoardEntry(onStream) : null,
				queue: channelEntries
					.filter((entry) => !entry.isOnStream)
					.map(toBoardEntry),
				hasNext: Boolean(StreamQueue.nextEntry(channelEntries)),
			};
		}),
		upcoming: Array.from(matches.values())
			.flatMap(({ status, match, queueMatch }) =>
				status !== "COMPLETED" &&
				!queuedMatchIds.has(match.id) &&
				match.opponent1 !== null &&
				match.opponent2 !== null
					? [{ ...queueMatch, status }]
					: [],
			)
			.toSorted(
				(a, b) =>
					(playOrder.get(a.id)?.rank ?? 0) - (playOrder.get(b.id)?.rank ?? 0),
			),
	};
}

function matchesById(tournament: Tournament) {
	const result = new Map<
		number,
		{ status: MatchStatus; match: MatchData; queueMatch: StreamQueueMatch }
	>();

	for (const bracket of tournament.brackets) {
		if (bracket.preview) continue;

		const statuses = bracket.matchStatuses();
		for (const match of bracket.data.match) {
			const status = statuses.get(match.id);
			if (!status) continue;

			result.set(match.id, {
				status,
				match,
				queueMatch: {
					id: match.id,
					name: StationsBoard.matchName(tournament, match.id),
					teams: [
						queueTeam(tournament, match.opponent1?.id),
						queueTeam(tournament, match.opponent2?.id),
					],
					score: [match.opponent1?.score ?? 0, match.opponent2?.score ?? 0],
				},
			});
		}
	}

	return result;
}

function queueTeam(
	tournament: Tournament,
	teamId: number | null | undefined,
): StreamQueueTeam | null {
	if (typeof teamId !== "number") return null;

	const team = tournament.teamById(teamId);
	if (!team) return null;

	return { id: team.id, name: team.name };
}
