/**
 * ETA simulation of a tournament: when its unfinished matches are expected to start. A match is ready once the matches
 * feeding it and its teams' earlier matches have ended (a started bracket's start time holds nothing back). Without
 * stations every match starts as soon as it is ready. With stations (a LAN) the matches are played out on them: a free
 * station plays the first match of its queue that is ready by then, else the first ready match no one placed in play
 * order ({@link PlayOrder}), the way auto-assignment would fill it. A station needs setup time before each match for the
 * teams to swap places, except for the match played now and the one queued after it: its teams wait by the station.
 *
 * A set's length comes from the games it has left. In a LAN the simulation runs once with every set ending in a sweep
 * (best case) and once with every set going the distance (worst case), each estimate being the range between the two.
 * Online every set takes its expected length: a few minutes to get going, then the games it is expected to last given
 * how even its teams are (see {@link MatchRating}). A set underway counts from when it became playable, a game running
 * longer than usual is taken to be almost over. A match becomes playable a little after the matches it waits on end.
 * Each estimate is a range around the expected time, wider the further out it is (errors of the sets before it add up).
 *
 * Matches not created yet whose teams are known (stream queue pairs: preview brackets, the next swiss round) are
 * simulated too, starting once their bracket can start. The cast channels' stream queues are played in order, the
 * on-stream entry first: an entry goes on stream once its match is ready and the previous one has ended plus a
 * turnaround. A held entry's match starts only then, which pushes back the matches after it. A LAN's stream station
 * (linked to a channel) plays that channel's queue in order and nothing else.
 *
 * A bracket yet to start is estimated to start at its start time, or once its source brackets end if later (swiss
 * rounds not generated yet aren't counted).
 */

import * as R from "remeda";
import type { TournamentRoundMaps } from "~/db/tables-json";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { MatchData } from "~/features/tournament-bracket/core/engine/types";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import * as MatchRating from "~/features/tournament-stream-queue/core/MatchRating";
import { minutesToMilliseconds } from "~/utils/dates";
import * as PlayOrder from "./PlayOrder";

/** LAN: minutes one game takes, getting the next game going included. */
const MINUTES_PER_GAME = 7;
/** LAN: minutes before a match on a station for the previous teams to get off and its teams to set up. */
const SETUP_MINUTES = 5;
/** Games of a set whose round has no map list, as a best of. */
const FALLBACK_BEST_OF = 3;
/** Favourite's chance to win a set whose teams' seeding skill isn't known, about the average of online sets. */
const FALLBACK_FAVOURITE_WINRATE = 0.7;

/** Online set lengths, tuned with `pnpm run backtest:etas` against finalized tournaments. */
export interface OnlineConstants {
	/** Minutes from a set becoming playable to its first game starting. */
	startOverheadMinutes: number;
	/** Minutes one game takes, getting the next game going included. */
	minutesPerGame: number;
	/** Minutes a game is expected to have left when its set is behind pace. */
	overdueGameMinutes: number;
	/** Minutes from the last match a match waits on ending to it becoming playable. */
	followUpMinutes: number;
	/** Half the width of an estimate's range in minutes, per square root of the minutes until it. */
	rangeSpread: number;
}

const ONLINE_CONSTANTS: OnlineConstants = {
	startOverheadMinutes: 3,
	minutesPerGame: 6.8,
	overdueGameMinutes: 2,
	followUpMinutes: 1,
	rangeSpread: 2,
};

/** Minutes from a match ending on stream to the next one going on stream. */
const STREAM_TURNAROUND_MINUTES = 4;

/** Pairs get ids no match can have. */
const PAIR_ID_OFFSET = -1_000_000_000;

/** @internal */
export const ETA_CONSTANTS = {
	MINUTES_PER_GAME,
	SETUP_MINUTES,
	STREAM_TURNAROUND_MINUTES,
	ONLINE: ONLINE_CONSTANTS,
};

/** Estimated time range, as timestamps in milliseconds. */
export interface EtaRange {
	earliest: number;
	latest: number;
}

/** A match not created yet, known by its bracket, round and two teams. */
export interface SimulatedPair {
	key: string;
	bracketIdx: number;
	roundNumber: number;
	teamIds: [number, number];
}

/** An entry of a cast channel's stream queue, of a match or of a pair not created yet. */
export interface StreamQueueSlot {
	entryId: number;
	matchId: number | null;
	/** {@link SimulatedPair.key} of an entry with no match yet. */
	pairKey: string | null;
	/** Its match's teams can't start it before it goes on stream. */
	isHeld: boolean;
	isOnStream: boolean;
}

/** A cast channel's stream queue in order, flagged entries left out. */
export interface StreamQueueOfChannel {
	/** The LAN station linked to the channel, playing its queue. */
	stationId: number | null;
	/** In queue order, the on-stream one is played first wherever it is. */
	slots: StreamQueueSlot[];
}

/** When a stream queue entry is expected to go on stream. */
export interface StreamQueueSlotEta {
	/** When the match's teams are ready to play it (a held match starts only when it goes on stream). */
	teamsReady: EtaRange;
	/** When the channel is done with the entries before it. */
	streamFree: EtaRange;
	/** The later of the two. */
	onStream: EtaRange;
}

export interface EtaSimulationResult {
	/** Estimated start of each unfinished match of the started brackets, missing when it can't be estimated. */
	matchStarts: Map<number, EtaRange>;
	/** Estimated start of each simulated pair, keyed by {@link SimulatedPair.key}. */
	pairStarts: Map<string, EtaRange>;
	/** Estimated start of each bracket yet to start that has a start time and whose source brackets have started, keyed by bracket index. */
	bracketStarts: Map<number, EtaRange>;
	/** Of each stream queue entry with a simulated match, keyed by entry id. The on-stream entry is left out. */
	streamQueueSlots: Map<number, StreamQueueSlotEta>;
}

type Scenario = "best" | "worst";

interface SimulatedMatch {
	id: number;
	rank: number;
	bracketIdx: number;
	/** Matches that have to end before this one can start: its feeders and its teams' previous matches. */
	dependencyIds: number[];
	/** Now, or the start time of its bracket yet to start if later. */
	earliestStart: number;
	/** From the last of its dependencies ending to it being ready. */
	followUp: number;
	durations: Record<Scenario, number>;
}

interface Scheduled {
	start: number;
	end: number;
}

interface SlotWindow {
	teamsReady: number;
	streamFree: number;
	onStream: number;
}

/** Estimated starts of the tournament's unfinished matches, its pairs, its stream queue entries and its brackets yet to start. */
export function simulate({
	tournament,
	stationIds,
	placements,
	now,
	pairs = [],
	streamQueues = [],
	onlineConstants = ONLINE_CONSTANTS,
}: {
	tournament: Tournament;
	/** In their order, the first one is filled first. */
	stationIds: number[];
	/**
	 * Each station's queue in order, finished matches included, and the matches kept in Waiting (`stationId: null`).
	 * A stream station's queue comes from its channel's stream queue instead.
	 */
	placements: Array<{ matchId: number; stationId: number | null }>;
	/** Timestamp in milliseconds. */
	now: number;
	pairs?: SimulatedPair[];
	/** Each cast channel's stream queue. */
	streamQueues?: StreamQueueOfChannel[];
	/** Only the backtest passes other values. */
	onlineConstants?: OnlineConstants;
}): EtaSimulationResult {
	const heldMatchIds = new Set(
		streamQueues.flatMap(({ slots }) =>
			slots.flatMap((slot) =>
				slot.isHeld && slot.matchId !== null ? [slot.matchId] : [],
			),
		),
	);
	const { matches, pairIdByKey } = simulatedMatches({
		tournament,
		now,
		pairs,
		heldMatchIds,
		onlineConstants,
	});

	const channels = streamQueues.map(({ slots }) =>
		R.sortBy(slots, (slot) => !slot.isOnStream).flatMap((slot) => {
			const simulatedId =
				slot.matchId ??
				(slot.pairKey !== null ? pairIdByKey.get(slot.pairKey) : undefined);
			const match =
				simulatedId !== undefined ? matches.get(simulatedId) : undefined;
			if (!match) return [];

			return [
				{
					entryId: slot.entryId,
					match,
					isHeld: slot.isHeld && !tournament.isLan,
					isOnStream: slot.isOnStream,
				},
			];
		}),
	);
	const channelIdxByStreamStationId = new Map(
		streamQueues.flatMap(({ stationId }, idx) =>
			stationId !== null && stationIds.includes(stationId)
				? [[stationId, idx] as const]
				: [],
		),
	);
	const queues = new Map(
		stationIds.map((stationId) => {
			const channelIdx = channelIdxByStreamStationId.get(stationId);
			if (channelIdx !== undefined) {
				return [
					stationId,
					R.uniqueBy(
						channels[channelIdx].map((slot) => slot.match),
						(match) => match.id,
					),
				];
			}

			return [
				stationId,
				placements
					.filter((row) => row.stationId === stationId)
					.flatMap((row) => {
						const match = matches.get(row.matchId);
						return match ? [match] : [];
					}),
			];
		}),
	);
	const streamStationIds = new Set(channelIdxByStreamStationId.keys());

	const runArgs = { matches, queues, streamStationIds, channels, now };
	const bestRun = run({ ...runArgs, scenario: "best" });
	const runs = {
		best: bestRun,
		// online sets take their expected length in both
		worst: tournament.isLan ? run({ ...runArgs, scenario: "worst" }) : bestRun,
	};
	const toRange = (bestValue: number, worstValue: number): EtaRange => {
		if (tournament.isLan) {
			return {
				earliest: Math.min(bestValue, worstValue),
				latest: Math.max(bestValue, worstValue),
			};
		}

		const halfWidth = minutesToMilliseconds(
			onlineConstants.rangeSpread *
				Math.sqrt(Math.max(0, bestValue - now) / 60_000),
		);
		return {
			earliest: Math.max(now, bestValue - halfWidth),
			latest: bestValue + halfWidth,
		};
	};

	const rangeOf = <K>(
		best: Map<K, number>,
		worst: Map<K, number>,
	): Map<K, EtaRange> => {
		const result = new Map<K, EtaRange>();
		for (const [key, bestValue] of best) {
			const worstValue = worst.get(key);
			if (worstValue === undefined) continue;

			result.set(key, toRange(bestValue, worstValue));
		}

		return result;
	};
	const starts = (scenario: Scenario) =>
		new Map(
			Array.from(runs[scenario].scheduled, ([id, { start }]) => [id, start]),
		);
	const allStarts = rangeOf(starts("best"), starts("worst"));

	const slotValues = (scenario: Scenario, field: keyof SlotWindow) =>
		new Map(
			Array.from(runs[scenario].windows, ([entryId, window]) => [
				entryId,
				window[field],
			]),
		);
	const slotRanges = R.mapToObj(
		["teamsReady", "streamFree", "onStream"] as const,
		(field) => [
			field,
			rangeOf(slotValues("best", field), slotValues("worst", field)),
		],
	);
	const streamQueueSlots = new Map<number, StreamQueueSlotEta>();
	for (const [entryId, onStream] of slotRanges.onStream) {
		streamQueueSlots.set(entryId, {
			teamsReady: slotRanges.teamsReady.get(entryId)!,
			streamFree: slotRanges.streamFree.get(entryId)!,
			onStream,
		});
	}

	return {
		matchStarts: new Map(Array.from(allStarts).filter(([id]) => !isPairId(id))),
		pairStarts: new Map(
			Array.from(pairIdByKey).flatMap(([key, id]) => {
				const range = allStarts.get(id);
				return range ? [[key, range] as const] : [];
			}),
		),
		bracketStarts: bracketStarts({ tournament, matches, runs, now, toRange }),
		streamQueueSlots,
	};
}

function isPairId(id: number) {
	return id <= PAIR_ID_OFFSET;
}

function simulatedMatches({
	tournament,
	now,
	pairs,
	heldMatchIds,
	onlineConstants,
}: {
	tournament: Tournament;
	now: number;
	pairs: SimulatedPair[];
	heldMatchIds: Set<number>;
	onlineConstants: OnlineConstants;
}) {
	const playOrder = PlayOrder.byMatchId(tournament);
	const followUp = tournament.isLan
		? 0
		: minutesToMilliseconds(onlineConstants.followUpMinutes);
	const durationsOf = (args: Omit<DurationArgs, "tournament" | "now">) =>
		tournament.isLan
			? lanDurations(args)
			: onlineDurations({ ...args, tournament, now, onlineConstants });

	const entries: Array<
		Omit<SimulatedMatch, "dependencyIds"> & {
			feederIds: number[];
			teamIds: number[];
		}
	> = [];
	for (const bracket of tournament.brackets) {
		if (bracket.preview) continue;

		const statuses = bracket.matchStatuses();
		const mapsByRoundId = new Map(
			bracket.data.round.map((round) => [round.id, round.maps ?? null]),
		);
		const feederIdsByMatchId = new Map<number, number[]>();
		for (const [matchId, nextMatchIds] of Engine.nextMatchIdsByMatchId(
			bracket.data,
		)) {
			for (const nextMatchId of nextMatchIds) {
				feederIdsByMatchId.set(nextMatchId, [
					...(feederIdsByMatchId.get(nextMatchId) ?? []),
					matchId,
				]);
			}
		}

		const unfinishedIds = new Set(
			bracket.data.match
				.filter((match) => statuses.get(match.id) !== "COMPLETED")
				.map((match) => match.id),
		);

		for (const match of bracket.data.match) {
			const position = playOrder.get(match.id);
			const isBye = !match.opponent1 || !match.opponent2;
			// e.g. a grand finals reset, played only if the grand finals call for it
			const hasNoTeamsComing =
				teamIdsOf(match).length === 0 &&
				!(feederIdsByMatchId.get(match.id) ?? []).some((feederId) =>
					unfinishedIds.has(feederId),
				);
			if (
				!position ||
				isBye ||
				hasNoTeamsComing ||
				!unfinishedIds.has(match.id)
			) {
				continue;
			}

			const isUnderway =
				statuses.get(match.id) === "STARTED" && !heldMatchIds.has(match.id);

			entries.push({
				id: match.id,
				rank: position.rank,
				bracketIdx: bracket.idx,
				feederIds: feederIdsByMatchId.get(match.id) ?? [],
				teamIds: teamIdsOf(match),
				earliestStart: now,
				followUp,
				durations: durationsOf({
					teamIds: [match.opponent1?.id ?? null, match.opponent2?.id ?? null],
					scores: [match.opponent1?.score ?? 0, match.opponent2?.score ?? 0],
					maps: mapsByRoundId.get(match.roundId) ?? null,
					underwaySince:
						isUnderway && match.startedAt
							? match.startedAt.epochMilliseconds
							: null,
				}),
			});
		}
	}

	const inRankOrder = R.sortBy(entries, (entry) => entry.rank);
	const simulatedIds = new Set(inRankOrder.map((entry) => entry.id));
	const previousMatchIdByTeamId = new Map<number, number>();
	const teamPreviousIdsOf = (teamIds: number[], id: number) => {
		const result = teamIds.flatMap((teamId) => {
			const previousId = previousMatchIdByTeamId.get(teamId);
			return previousId === undefined ? [] : [previousId];
		});
		for (const teamId of teamIds) previousMatchIdByTeamId.set(teamId, id);

		return result;
	};

	const result = new Map<number, SimulatedMatch>();
	for (const { feederIds, teamIds, ...entry } of inRankOrder) {
		result.set(entry.id, {
			...entry,
			dependencyIds: R.unique([
				...feederIds.filter((feederId) => simulatedIds.has(feederId)),
				...teamPreviousIdsOf(teamIds, entry.id),
			]),
		});
	}

	const pairIdByKey = new Map<string, number>();
	const lastRank = Math.max(0, ...inRankOrder.map((entry) => entry.rank));
	const pairsInOrder = R.sortBy(
		pairs,
		(pair) => pair.bracketIdx,
		(pair) => pair.roundNumber,
	);
	for (const [idx, pair] of pairsInOrder.entries()) {
		const bracket = tournament.bracketByIdx(pair.bracketIdx);
		if (!bracket) continue;

		const sourceIdxs = (bracket.sources ?? []).map(
			(source) => source.bracketIdx,
		);
		const startTime =
			bracket.startTime?.epochMilliseconds ??
			(sourceIdxs.length === 0 ? tournament.ctx.startsAt.epochMilliseconds : 0);
		const sourceMatchIds = bracket.preview
			? Array.from(result.values())
					.filter(
						(match) =>
							!isPairId(match.id) && sourceIdxs.includes(match.bracketIdx),
					)
					.map((match) => match.id)
			: [];
		const id = PAIR_ID_OFFSET - idx;
		const maps =
			bracket.data.round.find((round) => round.number === pair.roundNumber)
				?.maps ?? null;

		pairIdByKey.set(pair.key, id);
		result.set(id, {
			id,
			rank: lastRank + 1 + idx,
			bracketIdx: pair.bracketIdx,
			earliestStart: bracket.preview ? Math.max(now, startTime) : now,
			followUp,
			dependencyIds: R.unique([
				...sourceMatchIds,
				...teamPreviousIdsOf(pair.teamIds, id),
			]),
			durations: durationsOf({
				teamIds: pair.teamIds,
				scores: [0, 0],
				maps,
				underwaySince: null,
			}),
		});
	}

	return { matches: result, pairIdByKey };
}

interface DurationArgs {
	tournament: Tournament;
	teamIds: [number | null, number | null];
	/** Games won by each team so far. */
	scores: [number, number];
	maps: TournamentRoundMaps | null;
	/** Timestamp in milliseconds the set became playable, `null` unless it is playable now (and not held). */
	underwaySince: number | null;
	now: number;
}

function lanDurations({
	scores,
	maps,
}: Pick<DurationArgs, "scores" | "maps">): Record<Scenario, number> {
	const count = maps?.count ?? FALLBACK_BEST_OF;

	const gamesLeft = (() => {
		if (maps?.type === "PLAY_ALL") {
			const left = Math.max(0, count - scores[0] - scores[1]);
			return { best: left, worst: left };
		}

		const winsNeeded = Math.ceil(count / 2);
		const [left1, left2] = scores.map((score) =>
			Math.max(0, winsNeeded - score),
		);
		return {
			best: Math.min(left1, left2),
			worst: Math.max(0, left1 + left2 - 1),
		};
	})();

	return {
		best: minutesToMilliseconds(gamesLeft.best * MINUTES_PER_GAME),
		worst: minutesToMilliseconds(gamesLeft.worst * MINUTES_PER_GAME),
	};
}

function onlineDurations({
	tournament,
	teamIds,
	scores,
	maps,
	underwaySince,
	now,
	onlineConstants,
}: DurationArgs & { onlineConstants: OnlineConstants }): Record<
	Scenario,
	number
> {
	const { startOverheadMinutes, minutesPerGame, overdueGameMinutes } =
		onlineConstants;
	const ordinalOf = (teamId: number | null) =>
		teamId === null
			? null
			: (tournament.teamById(teamId)?.avgSeedingSkillOrdinal ?? null);
	const closeness = MatchRating.closeness([
		ordinalOf(teamIds[0]),
		ordinalOf(teamIds[1]),
	]);
	const favouriteIdx = closeness?.favouriteIdx ?? 0;

	const gamesLeft = expectedGamesLeft({
		favouriteWinrate: closeness?.favouriteWinrate ?? FALLBACK_FAVOURITE_WINRATE,
		scores: [scores[favouriteIdx], scores[1 - favouriteIdx]],
		maps,
	});
	const gamesPlayed = scores[0] + scores[1];
	const gamesMs = minutesToMilliseconds(gamesLeft * minutesPerGame);

	const expected = (() => {
		if (underwaySince === null) {
			return (
				(gamesPlayed === 0 ? minutesToMilliseconds(startOverheadMinutes) : 0) +
				gamesMs
			);
		}

		// a set behind pace is taken to be almost done with the game being played
		const currentGameStart = Math.max(
			underwaySince +
				minutesToMilliseconds(
					startOverheadMinutes + gamesPlayed * minutesPerGame,
				),
			now - minutesToMilliseconds(minutesPerGame - overdueGameMinutes),
		);

		return Math.max(0, currentGameStart + gamesMs - now);
	})();

	return { best: expected, worst: expected };
}

/**
 * Games a set is expected to have left, the favourite (first score) winning each game with the chance that gives it
 * its set winrate.
 * @internal
 */
export function expectedGamesLeft({
	favouriteWinrate,
	scores,
	maps,
}: {
	favouriteWinrate: number;
	/** The favourite's first. */
	scores: [number, number];
	maps: TournamentRoundMaps | null;
}) {
	const count = maps?.count ?? FALLBACK_BEST_OF;
	if (maps?.type === "PLAY_ALL") {
		return Math.max(0, count - scores[0] - scores[1]);
	}

	const winsNeeded = Math.ceil(count / 2);
	const gameWinrate = gameWinrateOf(favouriteWinrate, winsNeeded);

	const gamesLeftFrom = (wins: number, losses: number): number => {
		if (wins >= winsNeeded || losses >= winsNeeded) return 0;

		return (
			1 +
			gameWinrate * gamesLeftFrom(wins + 1, losses) +
			(1 - gameWinrate) * gamesLeftFrom(wins, losses + 1)
		);
	};

	return gamesLeftFrom(scores[0], scores[1]);
}

/** Chance to win a game that wins a first to `winsNeeded` set with the given chance. */
function gameWinrateOf(setWinrate: number, winsNeeded: number) {
	const setWinrateOf = (gameWinrate: number) => {
		let result = 0;
		let combinations = 1;
		for (let losses = 0; losses < winsNeeded; losses++) {
			if (losses > 0) {
				combinations = (combinations * (winsNeeded - 1 + losses)) / losses;
			}
			result +=
				combinations * gameWinrate ** winsNeeded * (1 - gameWinrate) ** losses;
		}
		return result;
	};

	let low = 0.5;
	let high = 1;
	for (let i = 0; i < 30; i++) {
		const middle = (low + high) / 2;
		if (setWinrateOf(middle) < setWinrate) {
			low = middle;
		} else {
			high = middle;
		}
	}

	return (low + high) / 2;
}

interface ChannelSlot {
	entryId: number;
	match: SimulatedMatch;
	isHeld: boolean;
	isOnStream: boolean;
}

function run({
	matches,
	queues,
	streamStationIds,
	channels,
	scenario,
	now,
}: {
	matches: Map<number, SimulatedMatch>;
	queues: Map<number, SimulatedMatch[]>;
	/** Stations playing only their queue, never a match on no station. */
	streamStationIds: Set<number>;
	channels: ChannelSlot[][];
	scenario: Scenario;
	now: number;
}) {
	const scheduled = new Map<number, Scheduled>();
	const windows = new Map<number, SlotWindow>();
	const schedule = (match: SimulatedMatch, start: number) => {
		const end = start + match.durations[scenario];
		scheduled.set(match.id, { start, end });

		return end;
	};

	const readyAt = (match: SimulatedMatch) => {
		let result = match.earliestStart;
		for (const dependencyId of match.dependencyIds) {
			const dependency = scheduled.get(dependencyId);
			if (!dependency) return null;

			result = Math.max(result, dependency.end + match.followUp);
		}

		return result;
	};

	const inRankOrder = R.sortBy(Array.from(matches.values()), (m) => m.rank);
	const streams = channels.map((slots) => ({
		slots,
		idx: 0,
		freeAt: now,
	}));
	const heldIds = new Set(
		channels.flatMap((slots) =>
			slots.flatMap((slot) => (slot.isHeld ? [slot.match.id] : [])),
		),
	);

	/** Puts the channel's entries on stream as far as their matches allow, `true` if any went. */
	const advanceStream = (stream: (typeof streams)[number]) => {
		let advanced = false;
		while (stream.idx < stream.slots.length) {
			const slot = stream.slots[stream.idx];
			const teamsReady = readyAt(slot.match);
			if (teamsReady === null) return advanced;

			if (heldIds.has(slot.match.id) && !scheduled.has(slot.match.id)) {
				schedule(slot.match, Math.max(teamsReady, stream.freeAt));
			}
			const played = scheduled.get(slot.match.id);
			if (!played) return advanced;

			const onStream = slot.isOnStream
				? played.start
				: Math.max(played.start, stream.freeAt);
			if (!slot.isOnStream) {
				windows.set(slot.entryId, {
					teamsReady,
					streamFree: stream.freeAt,
					onStream,
				});
			}
			stream.freeAt =
				onStream +
				(played.end - played.start) +
				minutesToMilliseconds(STREAM_TURNAROUND_MINUTES);
			stream.idx++;
			advanced = true;
		}

		return advanced;
	};

	/** A queue order the bracket can't follow (an entry waits on a match queued after it): the entry leaves the order. */
	const skipStuckSlot = () => {
		const stuck = streams.find((stream) => stream.idx < stream.slots.length);
		if (!stuck) return false;

		heldIds.delete(stuck.slots[stuck.idx].match.id);
		stuck.idx++;

		return true;
	};

	if (queues.size === 0) {
		let progressed = true;
		while (progressed) {
			progressed = false;
			for (const match of inRankOrder) {
				if (scheduled.has(match.id) || heldIds.has(match.id)) continue;

				const start = readyAt(match);
				if (start !== null) {
					schedule(match, start);
					progressed = true;
				}
			}
			for (const stream of streams) {
				if (advanceStream(stream)) progressed = true;
			}
			if (!progressed) progressed = skipStuckSlot();
		}

		return { scheduled, windows };
	}

	const queuedMatchIds = new Set(
		Array.from(queues.values()).flatMap((queue) => queue.map((m) => m.id)),
	);
	const unplaced = inRankOrder.filter((match) => !queuedMatchIds.has(match.id));
	const freeAtByStationId = new Map(
		Array.from(queues.keys()).map((stationId) => [stationId, now]),
	);
	const playedCountByStationId = new Map<number, number>();
	const playingNowStationIds = new Set<number>();
	const setupBefore = ({
		stationId,
		startsAt,
		isQueued,
	}: {
		stationId: number;
		startsAt: number;
		/** Queued on the station rather than taken from the matches on no station, whose teams are only sent there then. */
		isQueued: boolean;
	}) => {
		const playedCount = playedCountByStationId.get(stationId) ?? 0;
		const isPlayedNow = playedCount === 0 && startsAt === now;
		const isNextAfterPlayedNow =
			isQueued && playedCount === 1 && playingNowStationIds.has(stationId);

		return isPlayedNow || isNextAfterPlayedNow
			? 0
			: minutesToMilliseconds(SETUP_MINUTES);
	};

	let time: number | undefined = now;
	while (time !== undefined) {
		const currentTime: number = time;
		const isReady = (match: SimulatedMatch) => {
			const ready = readyAt(match);
			return !scheduled.has(match.id) && ready !== null && ready <= currentTime;
		};

		let pickedAny = true;
		while (pickedAny) {
			pickedAny = false;
			for (const [stationId, queue] of queues) {
				if (freeAtByStationId.get(stationId)! > currentTime) continue;

				const queuedMatch = queue.find(isReady);
				const match =
					queuedMatch ??
					(streamStationIds.has(stationId)
						? undefined
						: unplaced.find(isReady));
				if (!match) continue;

				if (currentTime === now) playingNowStationIds.add(stationId);
				const setup = setupBefore({
					stationId,
					startsAt: currentTime,
					isQueued: Boolean(queuedMatch),
				});
				freeAtByStationId.set(stationId, schedule(match, currentTime + setup));
				playedCountByStationId.set(
					stationId,
					(playedCountByStationId.get(stationId) ?? 0) + 1,
				);
				pickedAny = true;
			}
		}

		const upcomingTimes = [
			...freeAtByStationId.values(),
			...inRankOrder.flatMap((match) => {
				const ready = scheduled.has(match.id) ? null : readyAt(match);
				return ready === null ? [] : [ready];
			}),
		].filter((candidate) => candidate > currentTime);

		time = upcomingTimes.length > 0 ? Math.min(...upcomingTimes) : undefined;
	}

	// a LAN holds no matches for the stream, its queues follow the stations
	for (const stream of streams) {
		while (stream.idx < stream.slots.length) {
			advanceStream(stream);
			// its match is never played
			if (stream.idx < stream.slots.length) stream.idx++;
		}
	}

	return { scheduled, windows };
}

function bracketStarts({
	tournament,
	matches,
	runs,
	now,
	toRange,
}: {
	tournament: Tournament;
	matches: Map<number, SimulatedMatch>;
	runs: Record<Scenario, { scheduled: Map<number, Scheduled> }>;
	now: number;
	toRange: (best: number, worst: number) => EtaRange;
}) {
	const result = new Map<number, EtaRange>();

	for (const bracket of tournament.bracketsMeta) {
		if (!bracket.preview || !bracket.startTime) continue;

		const sourceIdxs = (bracket.sources ?? []).map(
			(source) => source.bracketIdx,
		);
		const sourcesStarted = sourceIdxs.every(
			(idx) => tournament.bracketMetaByIdx(idx)?.preview === false,
		);
		if (!sourcesStarted) continue;

		const sourceMatchIds = Array.from(matches.values())
			.filter(
				(match) => !isPairId(match.id) && sourceIdxs.includes(match.bracketIdx),
			)
			.map((match) => match.id);
		const startsAt = (scenario: Scenario) => {
			const ends = sourceMatchIds.map(
				(id) => runs[scenario].scheduled.get(id)?.end,
			);
			if (ends.some((end) => end === undefined)) return null;

			return Math.max(
				now,
				bracket.startTime!.epochMilliseconds,
				...(ends as number[]),
			);
		};

		const bestStart = startsAt("best");
		const worstStart = startsAt("worst");
		if (bestStart === null || worstStart === null) continue;

		result.set(bracket.idx, toRange(bestStart, worstStart));
	}

	return result;
}

function teamIdsOf(match: MatchData) {
	return [match.opponent1?.id, match.opponent2?.id].filter(
		(teamId): teamId is number => typeof teamId === "number",
	);
}
