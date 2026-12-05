/**
 * The stream page of a tournament: each cast channel's queue (the on-stream entry pinned first, then the rest in queue
 * order) and the matches that can be queued, grouped by round (the matches played at the same time: a round robin or
 * swiss round across the bracket's groups, an elimination round of one side): the ongoing and upcoming matches of the
 * started brackets that are in no queue, in play order, then the pairs of matches not created yet whose teams are known
 * (preview brackets with their teams settled, the next round of a swiss group whose current round is over). A bracket
 * reset that won't be played is left out, and the rounds of a round robin or swiss bracket stay in round number order.
 * A team not known yet of an elimination match is the bracket's estimate, see {@link Bracket.simulatedMatch}. Every
 * match with both teams (estimated or not) is rated, see {@link MatchRating}.
 *
 * Every match also gets an estimate of when it becomes playable, and every queue entry of when it goes on stream, from
 * the same simulation ({@link EtaSimulation}): the channel plays its queue in order, an entry going on stream once its
 * match is ready and the entry before it has ended. A held match becomes playable only then. When the teams are ready
 * well before the stream is (or the other way around) the entry says by how much.
 */
import * as R from "remeda";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import type { Bracket } from "~/features/tournament-bracket/core/Bracket";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { MatchStatus } from "~/features/tournament-bracket/core/engine/status";
import type { MatchData } from "~/features/tournament-bracket/core/engine/types";
import { getRounds } from "~/features/tournament-bracket/core/rounds";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { isEliminationType } from "~/features/tournament-bracket/tournament-bracket-utils";
import * as EtaSimulation from "~/features/tournament-stations/core/EtaSimulation";
import * as PlayOrder from "~/features/tournament-stations/core/PlayOrder";
import * as MatchRating from "./MatchRating";
import * as StreamQueue from "./StreamQueue";

/** A gap between the teams being ready and the stream being free shorter than this isn't pointed out. */
const SHOWN_GAP_MINUTES = 10;
/** Shown gaps are rounded to multiples of this. */
const GAP_MINUTES_STEP = 5;

/** A match as shown on the stream page. */
export interface StreamQueueMatch {
	/** `null` for a match not created yet, known only by its pair. */
	id: number | null;
	/** E.g. "Winners Round 2.3", prefixed by the bracket name when the tournament has several brackets. */
	name: string;
	/** `null` while the team is not known yet and can't be estimated. */
	teams: [StreamQueueTeam | null, StreamQueueTeam | null];
	/** Games won by each team so far. */
	score: [number, number];
	/** `null` while a team is not known or estimated. */
	ratings: StreamQueueMatchRatings | null;
	/** When the match is expected to become playable (now for a match playable already), `null` when it can't be estimated. */
	eta: EtaSimulation.EtaRange | null;
}

interface StreamQueueTeam {
	id: number;
	name: string;
	/** The team is the bracket's estimate of who plays the match, not known yet. */
	isEstimate: boolean;
}

interface StreamQueueMatchRatings {
	/** `null` when a team has no seeding skill. */
	closeness: MatchRating.Closeness | null;
	seedQuality: MatchRating.Rating;
}

export interface StreamQueueBoardEntry {
	id: number;
	status: StreamQueue.EntryStatus;
	isHeld: boolean;
	/** `null` when the entry's match is gone and its teams weren't known. */
	match: StreamQueueMatch | null;
	/** When the entry is expected to go on stream, `null` for the on-stream entry and when it can't be estimated. */
	streamEta: StreamEta | null;
}

interface StreamEta {
	onStream: EtaSimulation.EtaRange;
	/**
	 * `TEAMS_WAITING`: the match's teams are ready this many minutes before the stream is, `STREAM_IDLE`: the stream is
	 * free this many minutes before the teams are ready. `null` when the two are about the same.
	 */
	gap: { kind: "TEAMS_WAITING" | "STREAM_IDLE"; minutes: number } | null;
}

export interface StreamQueueBoardChannel {
	platform: StreamQueue.StreamQueueEntry["platform"];
	account: string;
	name: string;
	/**
	 * Name of the LAN station linked to the channel, playing its queue: the match it plays goes on stream by itself, so
	 * the channel has no Next match or Put on stream.
	 */
	stationName: string | null;
	/** The entry that station is busy with ({@link StreamQueue.stationEntry}), which leaves it on the stations board only. */
	stationEntryId: number | null;
	onStream: StreamQueueBoardEntry | null;
	/** The entries after the on-stream one, in queue order. */
	queue: StreamQueueBoardEntry[];
	/** Whether Next match has an entry to put on stream. */
	hasNext: boolean;
	/** The match Next match puts on stream, `null` when it has none. */
	nextMatchId: number | null;
	/** Why Next match has nothing to do, see {@link nextMatchBlockedReason}. */
	nextBlockedReason: ReturnType<typeof nextMatchBlockedReason>;
}

/** An existing match (queued by its id) or one not created yet, queued by its pair. */
export type StreamQueueUpcomingMatch = StreamQueueMatch & {
	/** Per team: how many matches of it wait in the stream queues to go on stream (flagged ones left out). */
	queuedCounts: [number, number];
} & (
		| { id: number; status: Exclude<MatchStatus, "COMPLETED">; pair: null }
		| { id: null; status: "NOT_STARTED"; pair: StreamQueue.StreamQueuePair }
	);

/** Matches of the upcoming list played at the same time. */
export interface StreamQueueUpcomingRound {
	key: string;
	bracketIdx: number;
	/** E.g. "Round 2" or "LB Round 1", prefixed by the bracket name when the tournament has several brackets. */
	name: string;
	/** Matches of the round queued or on stream already (flagged ones left out). */
	pickedMatchCount: number;
	matches: StreamQueueUpcomingMatch[];
}

/** A LAN station, linked to a cast channel when it is the channel's stream station. */
interface BoardStation {
	id: number;
	name: string;
	castAccount: StreamAccount | null;
}

/** The round a match belongs to in the upcoming list. */
interface MatchRound {
	key: string;
	bracketIdx: number;
	name: string;
	/** Of a round robin or swiss round, whose bracket plays its rounds in this order. `null` in elimination. */
	roundNumber: number | null;
}

/** A match not created yet whose teams are known, queueable by its pair. */
interface QueueablePair {
	pair: StreamQueue.StreamQueuePair;
	match: StreamQueueMatch;
	round: MatchRound;
}

/**
 * Each cast channel's queue and the matches in no queue by round: rounds with unfinished matches in play order, then
 * the rounds of queueable pairs. Rounds with nothing left to queue are left out.
 */
export function build(
	tournament: Tournament,
	{
		now = Date.now(),
		stations = null,
	}: {
		/** Timestamp in milliseconds the estimates count from. */
		now?: number;
		/** A LAN's stations and the matches queued on them, see {@link EtaSimulation.simulate}. */
		stations?: {
			/** In their order. */
			stations: BoardStation[];
			placements: Parameters<typeof EtaSimulation.simulate>[0]["placements"];
		} | null;
	} = {},
): {
	channels: StreamQueueBoardChannel[];
	upcoming: StreamQueueUpcomingRound[];
} {
	const pairs = new Map(
		queueablePairs(tournament).map((queueable) => [
			StreamQueue.pairKey(queueable.pair),
			queueable,
		]),
	);
	const entries = tournament.ctx.streamQueue;
	const etas = EtaSimulation.simulate({
		tournament,
		stationIds: (stations?.stations ?? []).map((station) => station.id),
		placements: stations?.placements ?? [],
		now,
		pairs: Array.from(pairs, ([key, { pair }]) => ({
			key,
			bracketIdx: pair.bracketIdx,
			roundNumber: pair.roundNumber,
			teamIds: [pair.teamOneId, pair.teamTwoId],
		})),
		streamQueues: simulatedStreamQueues(tournament, {
			stations: stations?.stations ?? [],
			pairKeys: new Set(pairs.keys()),
		}),
	});
	const matches = matchesById(tournament, etas.matchStarts);
	const queuedMatchIds = new Set(entries.map((entry) => entry.matchId));
	const queuedPairKeys = new Set(
		entries.flatMap((entry) => {
			const pair = StreamQueue.pairOf(entry);
			return entry.matchId === null && pair ? [StreamQueue.pairKey(pair)] : [];
		}),
	);
	const playOrder = PlayOrder.byMatchId(tournament);

	const toBoardEntry = (
		entry: StreamQueue.StreamQueueEntryWithStatus,
	): StreamQueueBoardEntry => {
		const isHeld = StreamQueue.holdsMatch(entry) && !tournament.isLan;

		const slot = etas.streamQueueSlots.get(entry.id);
		const slotEta = slot ? streamEtaOf(slot) : null;
		// a stream with nothing to show before the tournament has started is no news
		const streamEta =
			slotEta && !tournament.hasStarted && slotEta.gap?.kind === "STREAM_IDLE"
				? { ...slotEta, gap: null }
				: slotEta;

		if (entry.matchId !== null) {
			return {
				id: entry.id,
				status: entry.status,
				isHeld,
				match: matches.get(entry.matchId)?.queueMatch ?? null,
				streamEta,
			};
		}

		const pair = StreamQueue.pairOf(entry);
		const pairKey = pair ? StreamQueue.pairKey(pair) : null;
		const queueable = pairKey ? pairs.get(pairKey) : undefined;

		return {
			id: entry.id,
			status: queueable ? entry.status : "FLAGGED",
			isHeld,
			match: queueable
				? { ...queueable.match, eta: etas.pairStarts.get(pairKey!) ?? null }
				: pair
					? goneMatch(tournament, pair)
					: null,
			streamEta,
		};
	};

	const channels = (tournament.ctx.castAccounts ?? []).map(
		(castAccount): StreamQueueBoardChannel => {
			const channelEntries = StreamQueue.ofChannel(entries, castAccount);
			const onStream = channelEntries.find((entry) => entry.isOnStream);
			const next = StreamQueue.nextEntry(channelEntries);
			const board = {
				onStream: onStream ? toBoardEntry(onStream) : null,
				queue: channelEntries
					.filter((entry) => !entry.isOnStream)
					.map(toBoardEntry),
				hasNext: Boolean(next),
				nextMatchId: next?.matchId ?? null,
			};
			const streamStation = streamStationOf(
				stations?.stations ?? [],
				castAccount,
			);

			return {
				platform: castAccount.platform,
				account: castAccount.account,
				name: castAccount.name,
				stationName: streamStation?.name ?? null,
				stationEntryId: streamStation
					? (StreamQueue.stationEntry(channelEntries)?.id ?? null)
					: null,
				...board,
				nextBlockedReason: nextMatchBlockedReason(board),
			};
		},
	);
	const queuedCountByTeamId = queuedCountsOf(channels);
	const queuedCountOf = (team: StreamQueueTeam | null) =>
		team && !team.isEstimate ? (queuedCountByTeamId.get(team.id) ?? 0) : 0;
	const withQueuedCounts = <T extends StreamQueueMatch>(
		match: T,
	): T & { queuedCounts: [number, number] } => ({
		...match,
		queuedCounts: [
			queuedCountOf(match.teams[0]),
			queuedCountOf(match.teams[1]),
		],
	});

	const pickedCountByRoundKey = R.countBy(
		entries.flatMap((entry) => {
			if (entry.status === "FLAGGED") return [];

			const pair = StreamQueue.pairOf(entry);
			const round =
				entry.matchId !== null
					? matches.get(entry.matchId)?.round
					: pair
						? pairs.get(StreamQueue.pairKey(pair))?.round
						: undefined;

			return round ? [round.key] : [];
		}),
		(key) => key,
	);

	const upcoming: Array<{
		round: MatchRound;
		match: StreamQueueUpcomingMatch;
	}> = [
		...Array.from(matches.values())
			.toSorted(
				(a, b) =>
					(playOrder.get(a.match.id)?.rank ?? 0) -
					(playOrder.get(b.match.id)?.rank ?? 0),
			)
			.flatMap(({ status, match, queueMatch, round, willNotBePlayed }) =>
				status !== "COMPLETED" &&
				!willNotBePlayed &&
				!queuedMatchIds.has(match.id) &&
				match.opponent1 !== null &&
				match.opponent2 !== null
					? [
							{
								round,
								match: withQueuedCounts({ ...queueMatch, status, pair: null }),
							},
						]
					: [],
			),
		...Array.from(pairs.values()).flatMap(({ pair, match, round }) =>
			queuedPairKeys.has(StreamQueue.pairKey(pair))
				? []
				: [
						{
							round,
							match: withQueuedCounts({
								...match,
								eta: etas.pairStarts.get(StreamQueue.pairKey(pair)) ?? null,
								id: null,
								status: "NOT_STARTED" as const,
								pair,
							}),
						},
					],
		),
	];

	const rounds = new Map<
		string,
		{ round: MatchRound; upcomingRound: StreamQueueUpcomingRound }
	>();
	for (const { round, match } of upcoming) {
		const listed = rounds.get(round.key) ?? {
			round,
			upcomingRound: {
				key: round.key,
				bracketIdx: round.bracketIdx,
				name: round.name,
				pickedMatchCount: pickedCountByRoundKey[round.key] ?? 0,
				matches: [],
			},
		};
		listed.upcomingRound.matches.push(match);
		rounds.set(round.key, listed);
	}

	return {
		channels,
		upcoming: inRoundNumberOrder(Array.from(rounds.values())).map(
			(listed) => listed.upcomingRound,
		),
	};
}

/**
 * Each cast channel's stream queue as the ETA simulation plays it, flagged entries and pairs not among `pairKeys` left
 * out. A pair is held once its match is created. A channel linked to a station is played on it.
 */
export function simulatedStreamQueues(
	tournament: Tournament,
	{
		stations,
		pairKeys,
	}: {
		stations: Array<Pick<BoardStation, "id" | "castAccount">>;
		/** {@link StreamQueue.pairKey} of the pairs simulated. */
		pairKeys: Set<string>;
	},
): EtaSimulation.StreamQueueOfChannel[] {
	return (tournament.ctx.castAccounts ?? []).map((castAccount) => ({
		stationId: streamStationOf(stations, castAccount)?.id ?? null,
		slots: StreamQueue.ofChannel(
			tournament.ctx.streamQueue,
			castAccount,
		).flatMap((entry): EtaSimulation.StreamQueueSlot[] => {
			if (entry.status === "FLAGGED") return [];
			if (entry.matchId !== null) {
				return [
					{
						entryId: entry.id,
						matchId: entry.matchId,
						pairKey: null,
						isHeld: StreamQueue.holdsMatch(entry),
						isOnStream: entry.isOnStream,
					},
				];
			}

			const pair = StreamQueue.pairOf(entry);
			if (!pair || !pairKeys.has(StreamQueue.pairKey(pair))) return [];

			return [
				{
					entryId: entry.id,
					matchId: null,
					pairKey: StreamQueue.pairKey(pair),
					isHeld: true,
					isOnStream: false,
				},
			];
		}),
	}));
}

/**
 * Matches not created yet whose two teams are known: every match with both teams of a preview bracket whose teams are
 * settled, and the next round of each swiss group once every match of its current round is over (generated as the
 * organizer's advance would, without inserting it).
 */
export function queueablePairs(tournament: Tournament): QueueablePair[] {
	return tournament.brackets.flatMap((bracket) => {
		if (bracket.preview) {
			if (!bracket.participantsReady) return [];

			return previewMatchesInPlayOrder(bracket).flatMap((match) =>
				queueablePairOf(tournament, bracket, match),
			);
		}

		if (bracket.type !== "swiss") return [];

		return bracket.data.group.flatMap((group) => {
			const round = Engine.generateRound(bracket.data, {
				groupId: group.id,
				standings: bracket.standings,
				settings: bracket.settings,
			});
			if (!round.ok) return [];

			return round.value.matches.flatMap((match) =>
				queueablePairOf(tournament, bracket, {
					groupId: round.value.groupId,
					roundId: round.value.roundId,
					number: match.number,
					opponent1: match.opponent1,
					opponent2: match.opponent2,
				}),
			);
		});
	});
}

/**
 * Why Next match of the channel has no match to put on stream, `null` when it has: `EMPTY` with nothing queued after
 * the on-stream match, `NOT_STARTED` while a queued match isn't created yet (its bracket or round hasn't started), else
 * `FLAGGED` (no queued match happens).
 * @internal
 */
export function nextMatchBlockedReason(
	channel: Pick<StreamQueueBoardChannel, "hasNext" | "queue">,
) {
	if (channel.hasNext) return null;
	if (channel.queue.length === 0) return "EMPTY";

	return channel.queue.some((entry) => entry.status === "NOT_STARTED")
		? "NOT_STARTED"
		: "FLAGGED";
}

/**
 * When the entry goes on stream and the gap worth pointing out between its teams being ready and the stream being free
 * (the middles of the two estimates apart by {@link SHOWN_GAP_MINUTES} or more), in {@link GAP_MINUTES_STEP} steps.
 * @internal
 */
export function streamEtaOf(slot: EtaSimulation.StreamQueueSlotEta): StreamEta {
	const middle = (range: EtaSimulation.EtaRange) =>
		(range.earliest + range.latest) / 2;
	const teamsWaitingMinutes =
		(middle(slot.onStream) - middle(slot.teamsReady)) / 60_000;
	const streamIdleMinutes =
		(middle(slot.teamsReady) - middle(slot.streamFree)) / 60_000;
	const rounded = (minutes: number) =>
		Math.round(minutes / GAP_MINUTES_STEP) * GAP_MINUTES_STEP;

	return {
		onStream: slot.onStream,
		gap:
			teamsWaitingMinutes >= SHOWN_GAP_MINUTES
				? { kind: "TEAMS_WAITING", minutes: rounded(teamsWaitingMinutes) }
				: streamIdleMinutes >= SHOWN_GAP_MINUTES
					? { kind: "STREAM_IDLE", minutes: rounded(streamIdleMinutes) }
					: null,
	};
}

/** The pair an existing match is queued as, `null` while a team of it is not known. */
export function pairOfMatch(
	tournament: Tournament,
	matchId: number,
): StreamQueue.StreamQueuePair | null {
	const bracketIdx = tournament.matchIdToBracketIdx(matchId);
	if (bracketIdx === null) return null;

	const bracket = tournament.bracketByIdx(bracketIdx);
	const match = bracket?.data.match.find(
		(candidate) => candidate.id === matchId,
	);

	return bracket && match ? pairOfBracketMatch(bracket, match) : null;
}

function queueablePairOf(
	tournament: Tournament,
	bracket: Bracket,
	match: BracketMatch & Pick<MatchData, "groupId" | "number">,
): QueueablePair[] {
	const pair = pairOfBracketMatch(bracket, match);
	if (!pair) return [];

	return [
		{
			pair,
			round: roundOf(tournament, bracket, match),
			match: toQueueMatch(tournament, {
				id: null,
				name: matchName(tournament, bracket, match),
				teamIds: [pair.teamOneId, pair.teamTwoId],
			}),
		},
	];
}

type BracketMatch = Pick<MatchData, "roundId"> & {
	opponent1: { id: number | null } | null;
	opponent2: { id: number | null } | null;
};

function pairOfBracketMatch(
	bracket: Bracket,
	match: BracketMatch,
): StreamQueue.StreamQueuePair | null {
	const teamOneId = match.opponent1?.id;
	const teamTwoId = match.opponent2?.id;
	const roundNumber = roundNumberOf(bracket, match);
	if (
		typeof teamOneId !== "number" ||
		typeof teamTwoId !== "number" ||
		roundNumber === undefined
	) {
		return null;
	}

	return { bracketIdx: bracket.idx, roundNumber, teamOneId, teamTwoId };
}

/**
 * The matches of a bracket not started yet in the order they are played: round robin and swiss a round at a time across
 * the groups (round ids run a group at a time there), elimination as created.
 */
function previewMatchesInPlayOrder(bracket: Bracket) {
	if (isEliminationType(bracket.type)) {
		return bracket.data.match.toSorted(
			(a, b) => a.roundId - b.roundId || a.number - b.number,
		);
	}

	const roundNumberById = new Map(
		bracket.data.round.map((round) => [round.id, round.number]),
	);
	const groupNumberById = new Map(
		bracket.data.group.map((group) => [group.id, group.number]),
	);

	return R.sortBy(
		bracket.data.match,
		(match) => roundNumberById.get(match.roundId) ?? 0,
		(match) => groupNumberById.get(match.groupId) ?? 0,
		(match) => match.number,
	);
}

/**
 * The rounds with those of each round robin or swiss bracket put in round number order among themselves (its groups can
 * be on different rounds, and a round is listed where its first match not queued is). Other rounds keep their place.
 */
function inRoundNumberOrder<T extends { round: MatchRound }>(listed: T[]): T[] {
	const numberedByBracketIdx = R.mapValues(
		R.groupBy(
			listed.filter(({ round }) => round.roundNumber !== null),
			({ round }) => round.bracketIdx,
		),
		(ofBracket) => R.sortBy(ofBracket, ({ round }) => round.roundNumber ?? 0),
	);
	const placedCountByBracketIdx = new Map<number, number>();

	return listed.map((entry) => {
		const { bracketIdx, roundNumber } = entry.round;
		if (roundNumber === null) return entry;

		const placedCount = placedCountByBracketIdx.get(bracketIdx) ?? 0;
		placedCountByBracketIdx.set(bracketIdx, placedCount + 1);

		return numberedByBracketIdx[bracketIdx][placedCount];
	});
}

/** Per team id: its matches in the channels' queues waiting to go on stream, flagged ones left out. */
function queuedCountsOf(channels: StreamQueueBoardChannel[]) {
	const result = new Map<number, number>();

	for (const entry of channels.flatMap((channel) => channel.queue)) {
		if (entry.status === "FLAGGED") continue;

		for (const team of entry.match?.teams ?? []) {
			if (team && !team.isEstimate) {
				result.set(team.id, (result.get(team.id) ?? 0) + 1);
			}
		}
	}

	return result;
}

/** A pair that no longer happens: its teams under its bracket's name. */
function goneMatch(
	tournament: Tournament,
	pair: StreamQueue.StreamQueuePair,
): StreamQueueMatch {
	return toQueueMatch(tournament, {
		id: null,
		name:
			tournament.ctx.settings.bracketProgression[pair.bracketIdx]?.name ?? "",
		teamIds: [pair.teamOneId, pair.teamTwoId],
	});
}

function roundNumberOf(bracket: Bracket, match: Pick<MatchData, "roundId">) {
	return bracket.data.round.find((round) => round.id === match.roundId)?.number;
}

function matchesById(
	tournament: Tournament,
	matchStarts: Map<number, EtaSimulation.EtaRange>,
) {
	const result = new Map<
		number,
		{
			status: MatchStatus;
			match: MatchData;
			queueMatch: StreamQueueMatch & { id: number };
			round: MatchRound;
			willNotBePlayed: boolean;
		}
	>();

	for (const bracket of tournament.brackets) {
		if (bracket.preview) continue;

		const statuses = bracket.matchStatuses();
		const unneededBracketResetMatchIds = Engine.unneededBracketResetMatchIds(
			bracket.data,
		);
		for (const match of bracket.data.match) {
			const status = statuses.get(match.id);
			if (!status) continue;

			const simulatedMatch =
				typeof match.opponent1?.id === "number" &&
				typeof match.opponent2?.id === "number"
					? undefined
					: bracket.simulatedMatch(match.id);

			result.set(match.id, {
				status,
				match,
				willNotBePlayed: unneededBracketResetMatchIds.has(match.id),
				round: roundOf(tournament, bracket, match),
				queueMatch: toQueueMatch(tournament, {
					id: match.id,
					name: matchName(tournament, bracket, match),
					teamIds: [match.opponent1?.id, match.opponent2?.id],
					estimatedTeamIds: [
						simulatedMatch?.opponent1?.id,
						simulatedMatch?.opponent2?.id,
					],
					score: [match.opponent1?.score ?? 0, match.opponent2?.score ?? 0],
					eta: matchStarts.get(match.id) ?? null,
				}),
			});
		}
	}

	return result;
}

/**
 * Round robin and swiss: the round number across the bracket's groups. Elimination: the round of one side (winners and
 * losers apart) across the bracket's groups.
 */
function roundOf(
	tournament: Tournament,
	bracket: Bracket,
	match: Pick<MatchData, "groupId" | "roundId">,
): MatchRound {
	const round = bracket.data.round.find(
		(candidate) => candidate.id === match.roundId,
	);
	const withBracketName = (label: string) =>
		[
			tournament.ctx.settings.bracketProgression.length > 1
				? bracket.name
				: null,
			label,
		]
			.filter(Boolean)
			.join(" · ");

	if (!round) {
		return {
			key: `${bracket.idx}`,
			bracketIdx: bracket.idx,
			name: withBracketName(bracket.name),
			roundNumber: null,
		};
	}

	if (!isEliminationType(bracket.type)) {
		return {
			key: `${bracket.idx}:${round.number}`,
			bracketIdx: bracket.idx,
			name: withBracketName(`Round ${round.number}`),
			roundNumber: round.number,
		};
	}

	const side =
		bracket.type === "single_elimination"
			? "single"
			: round.section === "losers"
				? "losers"
				: "winners";
	const roundName = getRounds({
		bracketData: bracket.data,
		type: side,
		groupId: match.groupId,
	}).find((candidate) => candidate.id === round.id)?.name;

	return {
		key: `${bracket.idx}:${round.section}:${round.number}`,
		bracketIdx: bracket.idx,
		name: withBracketName(roundName ?? `Round ${round.number}`),
		roundNumber: null,
	};
}

function matchName(
	tournament: Tournament,
	bracket: Bracket,
	match: Pick<MatchData, "groupId" | "roundId" | "number">,
) {
	const showBracketName = tournament.ctx.settings.bracketProgression.length > 1;

	return [
		showBracketName ? bracket.name : null,
		tournament.roundNameOfMatch(bracket, match),
	]
		.filter(Boolean)
		.join(" · ");
}

/** A match as shown on the stream page, a team not known yet filled in by its estimate when there is one. */
function toQueueMatch<Id extends number | null>(
	tournament: Tournament,
	{
		id,
		name,
		teamIds,
		estimatedTeamIds = [undefined, undefined],
		score = [0, 0],
		eta = null,
	}: {
		id: Id;
		name: string;
		teamIds: [number | null | undefined, number | null | undefined];
		estimatedTeamIds?: [number | null | undefined, number | null | undefined];
		score?: [number, number];
		eta?: EtaSimulation.EtaRange | null;
	},
): StreamQueueMatch & { id: Id } {
	const teams = [0, 1].map(
		(idx) =>
			queueTeam(tournament, teamIds[idx], false) ??
			queueTeam(tournament, estimatedTeamIds[idx], true),
	) as StreamQueueMatch["teams"];

	return {
		id,
		name,
		teams,
		score,
		ratings: ratingsOf(tournament, teams),
		eta,
	};
}

function ratingsOf(
	tournament: Tournament,
	teams: StreamQueueMatch["teams"],
): StreamQueueMatchRatings | null {
	const [teamOne, teamTwo] = teams.map((team) =>
		team ? tournament.teamById(team.id) : undefined,
	);
	if (!teamOne || !teamTwo) return null;

	const fieldSizeOf = (startingBracketIdx: number | null) =>
		tournament.ctx.teams.filter(
			(team) => (team.startingBracketIdx ?? 0) === (startingBracketIdx ?? 0),
		).length;

	return {
		closeness: MatchRating.closeness([
			teamOne.avgSeedingSkillOrdinal,
			teamTwo.avgSeedingSkillOrdinal,
		]),
		seedQuality: MatchRating.seedQuality([
			{
				seed: teamOne.seed,
				fieldSize: fieldSizeOf(teamOne.startingBracketIdx),
			},
			{
				seed: teamTwo.seed,
				fieldSize: fieldSizeOf(teamTwo.startingBracketIdx),
			},
		]),
	};
}

function queueTeam(
	tournament: Tournament,
	teamId: number | null | undefined,
	isEstimate: boolean,
): StreamQueueTeam | null {
	if (typeof teamId !== "number") return null;

	const team = tournament.teamById(teamId);
	if (!team) return null;

	return { id: team.id, name: team.name, isEstimate };
}

function streamStationOf<T extends Pick<BoardStation, "castAccount">>(
	stations: T[],
	channel: StreamAccount,
) {
	return stations.find(
		(station) =>
			station.castAccount !== null &&
			LiveStream.isSameAccount(station.castAccount, channel),
	);
}
