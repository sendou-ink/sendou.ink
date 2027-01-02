import { describe, expect, test } from "vitest";
import type { TournamentRoundMaps } from "~/db/tables-json";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import {
	matchesOfRound,
	playedOut,
	reportWinner,
	teamIds,
} from "~/features/tournament-bracket/core/tests/bracket-fixtures";
import {
	progressions,
	roundMaps,
	testTournament,
} from "~/features/tournament-bracket/core/tests/test-utils";
import { minutesToMilliseconds } from "~/utils/dates";
import * as EtaSimulation from "./EtaSimulation";

const NOW = Temporal.Instant.from("2026-11-14T12:00:00Z").epochMilliseconds;
const LAN_VENUE = {
	name: "Austin Convention Center",
	address: "500 East Cesar Chavez Street, 78701 Austin, Texas, United States",
	city: "Austin",
	countryCode: "US",
	latitude: 30.2635,
	longitude: -97.7396,
	timezone: "America/Chicago",
};
const { MINUTES_PER_GAME, SETUP_MINUTES } = EtaSimulation.ETA_CONSTANTS;
const SETUP = minutesToMilliseconds(SETUP_MINUTES);

/** Milliseconds a set of the given games takes. */
const setOf = (games: number) =>
	minutesToMilliseconds(games * MINUTES_PER_GAME);
const BEST_OF_3 = { best: setOf(2), worst: setOf(3) };

const range = (earliest: number, latest = earliest) => ({
	earliest: NOW + earliest,
	latest: NOW + latest,
});

const singleElimination = (teamCount = 8) =>
	Engine.create({
		type: "single_elimination",
		seeding: teamIds(teamCount),
		settings: null,
	});

const firstRoundIds = (data: BracketData) =>
	matchesOfRound(data, "winners", 1).map((match) => match.id);

const finalId = (data: BracketData) => matchesOfRound(data, "winners", 2)[0].id;

const simulate = ({
	data,
	type = "single_elimination",
	stationIds = [],
	placements = [],
	streamQueues,
	startTime,
}: {
	data: BracketData;
	type?: "single_elimination" | "double_elimination" | "round_robin";
	stationIds?: number[];
	placements?: Array<{ matchId: number; stationId: number | null }>;
	streamQueues?: EtaSimulation.StreamQueueOfChannel[];
	/** Of the bracket, timestamp in milliseconds. */
	startTime?: number;
}) =>
	EtaSimulation.simulate({
		tournament: testTournament({
			data,
			ctx: {
				venue: LAN_VENUE,
				settings: {
					bracketProgression: [
						{
							name: "Main Bracket",
							type,
							requiresCheckIn: false,
							settings: {},
							startTime:
								startTime === undefined
									? undefined
									: Temporal.Instant.fromEpochMilliseconds(startTime),
						},
					],
				},
			},
		}),
		stationIds,
		placements,
		now: NOW,
		streamQueues,
	});

const slot = (
	matchId: number,
	{ isHeld = false, isOnStream = false } = {},
): EtaSimulation.StreamQueueSlot => ({
	entryId: matchId,
	matchId,
	pairKey: null,
	isHeld,
	isOnStream,
});

const withRoundMaps = (
	data: BracketData,
	maps: TournamentRoundMaps,
): BracketData => ({
	...data,
	round: data.round.map((round) => ({ ...round, maps })),
});

describe("EtaSimulation.simulate", () => {
	test("without stations starts each match once the matches feeding it have ended", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({ data });

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(range(0));
		expect(matchStarts.get(final)).toEqual(
			range(BEST_OF_3.best, BEST_OF_3.worst),
		);
	});

	test("plays one match at a time on a lone station, with setup time before each match on no station it takes", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({ data, stationIds: [101] });

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
		expect(matchStarts.get(final)).toEqual(
			range(2 * (BEST_OF_3.best + SETUP), 2 * (BEST_OF_3.worst + SETUP)),
		);
	});

	test("a stream station plays only its channel's stream queue", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101, 102],
			streamQueues: [
				{
					stationId: 101,
					slots: [
						{
							entryId: 1,
							matchId: final,
							pairKey: null,
							isHeld: false,
							isOnStream: false,
						},
					],
				},
			],
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
		expect(matchStarts.get(final)).toEqual(
			range(2 * BEST_OF_3.best + 2 * SETUP, 2 * BEST_OF_3.worst + 2 * SETUP),
		);
	});

	test("a stream station plays the on-stream match first wherever it is in the queue's order", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			streamQueues: [
				{
					stationId: 101,
					slots: [slot(first), slot(second, { isOnStream: true })],
				},
			],
		});

		expect(matchStarts.get(second)).toEqual(range(0));
		expect(matchStarts.get(first)).toEqual(
			range(BEST_OF_3.best, BEST_OF_3.worst),
		);
	});

	test("gives no setup time to the match queued after the one played now, but to the ones after it", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			placements: [first, second, final].map((matchId) => ({
				matchId,
				stationId: 101,
			})),
		});

		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best, BEST_OF_3.worst),
		);
		expect(matchStarts.get(final)).toEqual(
			range(2 * BEST_OF_3.best + SETUP, 2 * BEST_OF_3.worst + SETUP),
		);
	});

	test("plays as many matches at once as there are stations, in play order", () => {
		const data = singleElimination();
		const [first, second, third, fourth] = firstRoundIds(data);

		const { matchStarts } = simulate({ data, stationIds: [101, 102] });

		expect(
			[first, second, third, fourth].map((id) => matchStarts.get(id)),
		).toEqual([
			range(0),
			range(0),
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		]);
	});

	test("follows a station's queue before matches on no station", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			placements: [{ matchId: second, stationId: 101 }],
		});

		expect(matchStarts.get(second)).toEqual(range(0));
		expect(matchStarts.get(first)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
	});

	test("plays only a station's own queued matches on it", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101, 102],
			placements: [
				{ matchId: first, stationId: 101 },
				{ matchId: second, stationId: 101 },
			],
		});

		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best, BEST_OF_3.worst),
		);
	});

	test("skips a queued match that can't be played yet", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			placements: [
				{ matchId: final, stationId: 101 },
				{ matchId: first, stationId: 101 },
			],
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
		expect(matchStarts.get(final)).toEqual(
			range(2 * (BEST_OF_3.best + SETUP), 2 * (BEST_OF_3.worst + SETUP)),
		);
	});

	test("gives a station idle now setup time before the first match it gets later", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101, 102, 103],
			placements: [
				{ matchId: first, stationId: 101 },
				{ matchId: second, stationId: 102 },
				{ matchId: final, stationId: 103 },
			],
		});

		expect(matchStarts.get(final)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
	});

	test("plays a match kept in Waiting by hand like one on no station", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			placements: [{ matchId: first, stationId: null }],
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
		);
	});

	test("counts only the games a set underway has left", () => {
		let data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		data = Engine.reportResult(data, {
			matchId: first,
			scores: [1, 0],
		}).data;

		const { matchStarts } = simulate({
			data,
			stationIds: [101],
			placements: [{ matchId: first, stationId: 101 }],
		});

		expect(matchStarts.get(second)).toEqual(
			range(setOf(1) + SETUP, setOf(2) + SETUP),
		);
	});

	test("starts the playable matches of a started bracket now even if its start time is yet to come", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data,
			startTime: NOW + minutesToMilliseconds(30),
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.get(second)).toEqual(range(0));
	});

	test("starts a pair of a bracket yet to start at the bracket's start time", () => {
		const startsIn = minutesToMilliseconds(30);

		const { pairStarts } = EtaSimulation.simulate({
			tournament: testTournament({
				ctx: {
					venue: LAN_VENUE,
					settings: {
						bracketProgression: [
							{
								name: "Main Bracket",
								type: "single_elimination",
								requiresCheckIn: false,
								settings: {},
								startTime: Temporal.Instant.fromEpochMilliseconds(
									NOW + startsIn,
								),
							},
						],
					},
				},
			}),
			stationIds: [],
			placements: [],
			now: NOW,
			pairs: [{ key: "pair", bracketIdx: 0, roundNumber: 1, teamIds: [1, 2] }],
		});

		expect(pairStarts.get("pair")).toEqual(range(startsIn));
	});

	test("estimates nothing for finished matches", () => {
		const data = singleElimination(4);
		const [first] = firstRoundIds(data);

		const { matchStarts } = simulate({
			data: reportWinner(data, first, "opponent1"),
		});

		expect(matchStarts.has(first)).toBe(false);
	});

	test("estimates a grand finals reset only while the grand finals can call for it", () => {
		const doubleElimination = Engine.create({
			type: "double_elimination",
			seeding: teamIds(4),
			settings: null,
		});
		const resetId = matchesOfRound(doubleElimination, "finals", 2)[0].id;

		const before = simulate({
			data: doubleElimination,
			type: "double_elimination",
			stationIds: [101],
		});
		// the winners side team wins the grand finals, no reset
		const after = simulate({
			data: playedOut(doubleElimination),
			type: "double_elimination",
			stationIds: [101],
		});

		expect(before.matchStarts.has(resetId)).toBe(true);
		expect(after.matchStarts.size).toBe(0);
	});

	test.each([
		{
			why: "play all plays every game",
			maps: roundMaps.playAll3,
			expected: { best: setOf(3), worst: setOf(3) },
		},
		{
			why: "best of 5 ends after 3 to 5 games",
			maps: roundMaps.bestOf5Counterpick,
			expected: { best: setOf(3), worst: setOf(5) },
		},
	])(
		"takes the set length from the round's maps: $why",
		({ maps, expected }) => {
			const data = withRoundMaps(singleElimination(4), maps);
			const final = finalId(data);

			const { matchStarts } = simulate({ data });

			expect(matchStarts.get(final)).toEqual(
				range(expected.best, expected.worst),
			);
		},
	);

	test("lets a team's next match wait for its previous one even with stations free", () => {
		const data = Engine.create({
			type: "round_robin",
			seeding: teamIds(4),
			settings: null,
		});
		const teamOneMatches = data.match.filter(
			(match) => match.opponent1?.id === 1 || match.opponent2?.id === 1,
		);

		const { matchStarts } = simulate({
			data,
			type: "round_robin",
			stationIds: [101, 102, 103],
		});

		expect(teamOneMatches.map((match) => matchStarts.get(match.id))).toEqual([
			range(0),
			range(BEST_OF_3.best + SETUP, BEST_OF_3.worst + SETUP),
			range(2 * (BEST_OF_3.best + SETUP), 2 * (BEST_OF_3.worst + SETUP)),
		]);
	});
});

describe("EtaSimulation.simulate bracketStarts", () => {
	const groups = () =>
		Engine.create({
			type: "round_robin",
			seeding: teamIds(4),
			settings: null,
		});

	const topCutStartsIn = (
		data: BracketData,
		startTime: Temporal.Instant | null,
	) =>
		EtaSimulation.simulate({
			tournament: testTournament({
				data,
				ctx: {
					venue: LAN_VENUE,
					settings: {
						bracketProgression: [
							progressions.roundRobinToSingleElimination[0],
							{
								...progressions.roundRobinToSingleElimination[1],
								startTime: startTime ?? undefined,
							},
						],
					},
				},
			}),
			stationIds: [],
			placements: [],
			now: NOW,
		}).bracketStarts.get(1);

	test("starts a bracket yet to start once its source bracket ends", () => {
		const startTime = Temporal.Instant.fromEpochMilliseconds(NOW);

		// three rounds of best of 3
		expect(topCutStartsIn(groups(), startTime)).toEqual(
			range(3 * BEST_OF_3.best, 3 * BEST_OF_3.worst),
		);
	});

	test("starts a bracket yet to start at its start time when its source bracket ends before", () => {
		const startsAt = NOW + minutesToMilliseconds(120);

		expect(
			topCutStartsIn(
				groups(),
				Temporal.Instant.fromEpochMilliseconds(startsAt),
			),
		).toEqual(range(minutesToMilliseconds(120)));
	});

	test("estimates no start for a bracket yet to start without a start time", () => {
		expect(topCutStartsIn(groups(), null)).toBeUndefined();
	});

	test("estimates no start for a bracket whose source bracket hasn't started", () => {
		const startTime = Temporal.Instant.fromEpochMilliseconds(NOW);
		const [groupsStage, topCut] = progressions.roundRobinToSingleElimination;

		const { bracketStarts } = EtaSimulation.simulate({
			tournament: testTournament({
				data: groups(),
				ctx: {
					venue: LAN_VENUE,
					settings: {
						bracketProgression: [
							groupsStage,
							{ ...topCut, startTime },
							{
								...topCut,
								name: "B2",
								startTime,
								sources: [{ bracketIdx: 1, placements: [1, 2] }],
							},
						],
					},
				},
			}),
			stationIds: [],
			placements: [],
			now: NOW,
		});

		expect(bracketStarts.has(1)).toBe(true);
		expect(bracketStarts.has(2)).toBe(false);
	});
});

describe("EtaSimulation.simulate online", () => {
	const ONLINE = EtaSimulation.ETA_CONSTANTS.ONLINE;
	const TURNAROUND = minutesToMilliseconds(
		EtaSimulation.ETA_CONSTANTS.STREAM_TURNAROUND_MINUTES,
	);
	const FOLLOW_UP = minutesToMilliseconds(ONLINE.followUpMinutes);
	/** Milliseconds a best of 3 not started yet is expected to take, its teams' seeding skill not known. */
	const SET = minutesToMilliseconds(
		ONLINE.startOverheadMinutes +
			EtaSimulation.expectedGamesLeft({
				favouriteWinrate: 0.7,
				scores: [0, 0],
				maps: null,
			}) *
				ONLINE.minutesPerGame,
	);

	const simulateOnline = ({
		data,
		streamQueues,
		pairs,
		isLan = false,
	}: {
		data: BracketData;
		streamQueues?: EtaSimulation.StreamQueueSlot[][];
		pairs?: EtaSimulation.SimulatedPair[];
		isLan?: boolean;
	}) =>
		EtaSimulation.simulate({
			tournament: testTournament({
				data,
				ctx: {
					venue: isLan ? LAN_VENUE : null,
					settings: {
						bracketProgression: [
							{
								name: "Main Bracket",
								type: "single_elimination",
								requiresCheckIn: false,
								settings: {},
							},
						],
					},
				},
			}),
			stationIds: [],
			placements: [],
			now: NOW,
			streamQueues: streamQueues?.map((slots) => ({ stationId: null, slots })),
			pairs,
		});

	/** Middle of the range in milliseconds from now. */
	const middleOf = (eta: EtaSimulation.EtaRange | undefined) => {
		if (!eta) throw new Error("No estimate");
		return (eta.earliest + eta.latest) / 2 - NOW;
	};
	/** The range of an estimate that many milliseconds out, its start cut at now as a close one's is. */
	const rangeAround = (estimate: number) => {
		const halfWidth = minutesToMilliseconds(
			ONLINE.rangeSpread * Math.sqrt(estimate / 60_000),
		);
		return range(Math.max(0, estimate - halfWidth), estimate + halfWidth);
	};

	test("starts a match once the sets it waits on are expected to end, a little later", () => {
		const data = singleElimination(4);
		const [first] = firstRoundIds(data);

		const { matchStarts } = simulateOnline({ data });

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(middleOf(matchStarts.get(finalId(data)))).toBeCloseTo(
			SET + FOLLOW_UP,
		);
	});

	test("widens the range the further out the estimate is", () => {
		const data = singleElimination(8);
		const [semifinal] = matchesOfRound(data, "winners", 2);
		const [final] = matchesOfRound(data, "winners", 3);

		const { matchStarts } = simulateOnline({ data });
		const width = (matchId: number) => {
			const eta = matchStarts.get(matchId)!;
			return eta.latest - eta.earliest;
		};

		expect(width(semifinal.id)).toBeGreaterThan(0);
		expect(width(final.id)).toBeGreaterThan(width(semifinal.id));
	});

	test("counts a set underway from when it became playable", () => {
		let data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		data = reportWinner(data, second, "opponent1");
		data = {
			...data,
			match: data.match.map((match) =>
				match.id === first
					? {
							...match,
							startedAt: Temporal.Instant.fromEpochMilliseconds(
								NOW - minutesToMilliseconds(1),
							),
						}
					: match,
			),
		};

		const { matchStarts } = simulateOnline({ data });

		expect(middleOf(matchStarts.get(finalId(data)))).toBeCloseTo(
			SET - minutesToMilliseconds(1) + FOLLOW_UP,
		);
	});

	test("takes the game being played in a set behind pace to be almost over", () => {
		let data = singleElimination(4);
		const [first, second] = firstRoundIds(data);
		data = reportWinner(data, second, "opponent1");
		data = Engine.reportResult(data, { matchId: first, scores: [1, 1] }).data;
		data = {
			...data,
			match: data.match.map((match) =>
				match.id === first
					? {
							...match,
							startedAt: Temporal.Instant.fromEpochMilliseconds(
								NOW - minutesToMilliseconds(60),
							),
						}
					: match,
			),
		};

		const { matchStarts } = simulateOnline({ data });

		const expected = rangeAround(
			minutesToMilliseconds(ONLINE.overdueGameMinutes) + FOLLOW_UP,
		);
		const estimate = matchStarts.get(finalId(data));
		expect(estimate?.earliest).toBeCloseTo(expected.earliest);
		expect(estimate?.latest).toBeCloseTo(expected.latest);
	});

	test("puts a queued match on stream once the one before it has ended and the turnaround is over", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts, streamQueueSlots } = simulateOnline({
			data,
			streamQueues: [[slot(first, { isOnStream: true }), slot(second)]],
		});

		expect(matchStarts.get(second)).toEqual(range(0));
		expect(middleOf(streamQueueSlots.get(second)?.teamsReady)).toBe(0);
		expect(middleOf(streamQueueSlots.get(second)?.onStream)).toBeCloseTo(
			SET + TURNAROUND,
		);
		expect(streamQueueSlots.has(first)).toBe(false);
	});

	test("plays the on-stream match first wherever it is in the queue's order", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { streamQueueSlots } = simulateOnline({
			data,
			streamQueues: [[slot(first), slot(second, { isOnStream: true })]],
		});

		expect(middleOf(streamQueueSlots.get(first)?.onStream)).toBeCloseTo(
			SET + TURNAROUND,
		);
		expect(streamQueueSlots.has(second)).toBe(false);
	});

	test("starts a held match only when it goes on stream, pushing back the matches after it", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts, streamQueueSlots } = simulateOnline({
			data,
			streamQueues: [[slot(first), slot(second, { isHeld: true })]],
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(middleOf(matchStarts.get(second))).toBeCloseTo(SET + TURNAROUND);
		expect(middleOf(streamQueueSlots.get(second)?.teamsReady)).toBe(0);
		expect(middleOf(matchStarts.get(finalId(data)))).toBeCloseTo(
			2 * SET + TURNAROUND + FOLLOW_UP,
		);
	});

	test("holds nothing in a LAN", () => {
		const data = singleElimination(4);
		const [first, second] = firstRoundIds(data);

		const { matchStarts, streamQueueSlots } = simulateOnline({
			data,
			isLan: true,
			streamQueues: [[slot(first), slot(second, { isHeld: true })]],
		});

		expect(matchStarts.get(second)).toEqual(range(0));
		expect(streamQueueSlots.get(second)?.onStream).toEqual(
			range(BEST_OF_3.best + TURNAROUND, BEST_OF_3.worst + TURNAROUND),
		);
	});

	test("takes an entry the bracket can't play in queue order out of the order", () => {
		const data = singleElimination(4);
		const [first] = firstRoundIds(data);
		const final = finalId(data);

		const { matchStarts, streamQueueSlots } = simulateOnline({
			data,
			streamQueues: [
				[slot(final, { isHeld: true }), slot(first, { isHeld: true })],
			],
		});

		expect(matchStarts.get(first)).toEqual(range(0));
		expect(matchStarts.has(final)).toBe(true);
		expect(streamQueueSlots.has(final)).toBe(false);
		expect(streamQueueSlots.has(first)).toBe(true);
	});

	test("starts a pair of a started bracket (the next swiss round) now", () => {
		const { pairStarts } = simulateOnline({
			data: singleElimination(4),
			pairs: [
				{ key: "pair", bracketIdx: 0, roundNumber: 2, teamIds: [101, 102] },
			],
		});

		expect(pairStarts.get("pair")).toEqual(range(0));
	});

	test("puts a queued pair on stream like a match", () => {
		const data = singleElimination(4);
		const [first] = firstRoundIds(data);

		const { streamQueueSlots } = simulateOnline({
			data,
			pairs: [
				{ key: "pair", bracketIdx: 0, roundNumber: 2, teamIds: [101, 102] },
			],
			streamQueues: [
				[
					slot(first, { isOnStream: true }),
					{
						entryId: 99,
						matchId: null,
						pairKey: "pair",
						isHeld: true,
						isOnStream: false,
					},
				],
			],
		});

		expect(middleOf(streamQueueSlots.get(99)?.onStream)).toBeCloseTo(
			SET + TURNAROUND,
		);
	});

	test("starts a pair of a bracket yet to start once its source bracket's matches end", () => {
		const groupsData = Engine.create({
			type: "round_robin",
			seeding: teamIds(4),
			settings: null,
		});
		const startTime = Temporal.Instant.fromEpochMilliseconds(NOW);
		const [groupsStage, topCut] = progressions.roundRobinToSingleElimination;

		const { pairStarts, bracketStarts } = EtaSimulation.simulate({
			tournament: testTournament({
				data: groupsData,
				ctx: {
					settings: {
						bracketProgression: [groupsStage, { ...topCut, startTime }],
					},
				},
			}),
			stationIds: [],
			placements: [],
			now: NOW,
			pairs: [
				{ key: "pair", bracketIdx: 1, roundNumber: 1, teamIds: [101, 102] },
			],
		});

		expect(middleOf(pairStarts.get("pair"))).toBeCloseTo(
			middleOf(bracketStarts.get(1)) + FOLLOW_UP,
		);
	});
});

describe("EtaSimulation.expectedGamesLeft", () => {
	test.each([
		{
			why: "even best of 3",
			winrate: 0.5,
			scores: [0, 0],
			maps: null,
			expected: 2.5,
		},
		{
			why: "a game each",
			winrate: 0.5,
			scores: [1, 1],
			maps: null,
			expected: 1,
		},
		{ why: "decided", winrate: 0.9, scores: [2, 0], maps: null, expected: 0 },
		{
			why: "play all",
			winrate: 0.9,
			scores: [1, 0],
			maps: roundMaps.playAll3,
			expected: 2,
		},
	] as const)("$why: $expected", ({ winrate, scores, maps, expected }) => {
		expect(
			EtaSimulation.expectedGamesLeft({
				favouriteWinrate: winrate,
				scores: [...scores],
				maps,
			}),
		).toBeCloseTo(expected);
	});

	test("expects a one-sided set to be shorter", () => {
		const gamesLeft = (favouriteWinrate: number) =>
			EtaSimulation.expectedGamesLeft({
				favouriteWinrate,
				scores: [0, 0],
				maps: null,
			});

		expect(gamesLeft(0.95)).toBeLessThan(gamesLeft(0.6));
	});
});
