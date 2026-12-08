import { describe, expect, test } from "vitest";
import type { TournamentStageSettings } from "~/db/tables-json";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	LOW_INK_AUGUST_2025,
	LOW_INK_AUGUST_2026_ROUND_3,
	RUSH_WEEKEND_3,
} from "~/features/tournament-bracket/core/tests/mocks-swiss";
import { ZONES_WEEKLY_38 } from "~/features/tournament-bracket/core/tests/mocks-zones-weekly";
import { invariant } from "~/utils/invariant";
import { unwrap } from "~/utils/result";
import * as Engine from "./engine";
import { countFloats, pairUp } from "./engine/swiss/pairing";
import * as TeamStatus from "./engine/swiss/team-status";
import type { MatchData } from "./engine/types";

const Swiss = {
	...TeamStatus,
	pairUp,
	countFloats,
	create: (args: { seeding: number[]; settings?: TournamentStageSettings }) =>
		Engine.create({
			...args,
			type: "swiss",
			settings: args.settings ?? null,
		}),
};

describe("Swiss", () => {
	const createArgsWithDefaults = (
		args: Partial<Parameters<typeof Swiss.create>[0]> = {},
	): Parameters<typeof Swiss.create>[0] => {
		return {
			seeding: [1, 2, 3, 4],
			settings: {},
			...args,
		};
	};

	describe("create()", () => {
		test("creates a swiss bracket with correct amount of initial matches", () => {
			const data = Swiss.create(createArgsWithDefaults());

			expect(data.match).toHaveLength(2);
		});

		test("creates a swiss bracket with correct amount of rounds as default", () => {
			const data = Swiss.create(createArgsWithDefaults());

			expect(data.round).toHaveLength(5);
		});

		test("creates a swiss bracket with correct amount of rounds as parameter", () => {
			const data = Swiss.create(
				createArgsWithDefaults({
					settings: {
						groupCount: 1,
						roundCount: 4,
					},
				}),
			);

			expect(data.round).toHaveLength(4);
		});

		test("creates a swiss bracket with two groups", () => {
			const data = Swiss.create(
				createArgsWithDefaults({
					settings: {
						groupCount: 2,
						roundCount: 5,
					},
				}),
			);

			expect(data.round).toHaveLength(10);

			const matchGroupIds = data.match.map((m) => m.groupId);
			expect(matchGroupIds).toContain(0);
			expect(matchGroupIds).toContain(1);
		});

		test("every team has a match", () => {
			const data = Swiss.create(createArgsWithDefaults());

			for (const teamId of [1, 2, 3, 4]) {
				expect(
					data.match.some(
						(match) =>
							match.opponent1?.id === teamId || match.opponent2?.id === teamId,
					),
				).toBe(true);
			}
		});

		test("assigns a BYE if odd number of teams", () => {
			const data = Swiss.create(
				createArgsWithDefaults({
					seeding: [1, 2, 3, 4, 5],
				}),
			);

			const byes = data.match.filter((match) => match.opponent2 === null);
			expect(byes).toHaveLength(1);
		});

		test("if no teams, should generate a bracket data with no matches", () => {
			const data = Swiss.create(createArgsWithDefaults({ seeding: [] }));

			expect(data.match).toHaveLength(0);
		});

		describe("with two groups", () => {
			const data = () =>
				Swiss.create(
					createArgsWithDefaults({
						seeding: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
						settings: { groupCount: 2, roundCount: 3 },
					}),
				);

			test("splits the teams between the groups without adding any", () => {
				const teamsByGroup = [0, 1].map((groupId) =>
					data()
						.match.filter((match) => match.groupId === groupId)
						.flatMap((match) => [match.opponent1?.id, match.opponent2?.id])
						.filter((id) => id !== undefined)
						.sort((a, b) => a! - b!),
				);

				expect(teamsByGroup).toEqual([
					[1, 3, 5, 7, 9],
					[2, 4, 6, 8, 10],
				]);
			});

			test("puts every first round match in the first round of its own group", () => {
				const bracket = data();

				for (const match of bracket.match) {
					const round = bracket.round.find((r) => r.id === match.roundId);

					expect(round?.groupId).toBe(match.groupId);
					expect(round?.number).toBe(1);
				}
			});

			test("numbers the first round matches of every group from 1, the bye last", () => {
				const bracket = data();

				for (const groupId of [0, 1]) {
					const matches = bracket.match.filter(
						(match) => match.groupId === groupId,
					);

					expect(matches.map((match) => match.number)).toEqual([1, 2, 3]);
					expect(matches.at(-1)?.opponent2).toBeNull();
				}
			});
		});
	});

	describe("generateMatchUps()", () => {
		describe("Zones Weekly 38", () => {
			const tournament = new Tournament({
				...ZONES_WEEKLY_38(),
			});

			const bracket = tournament.bracketByIdx(0)!;

			const matches = unwrap(
				Engine.generateRound(bracket.data as Engine.BracketData, {
					groupId: 4443,
					standings: bracket.standings,
					settings: bracket.settings,
				}),
			).matches;

			test("finds new opponents for each team in the last round", () => {
				for (const match of matches) {
					if (match.opponent2 === null) continue;

					const opponent1 = match.opponent1!.id as number;
					const opponent2 = match.opponent2.id as number;

					const existingMatch = bracket.data.match.find(
						(m) =>
							(m.opponent1?.id === opponent1 &&
								m.opponent2?.id === opponent2) ||
							(m.opponent1?.id === opponent2 && m.opponent2?.id === opponent1),
					);

					expect(existingMatch).toBeUndefined();
				}
			});

			test("generates a bye", () => {
				const byes = matches.filter((match) => match.opponent2 === null);
				expect(byes).toHaveLength(1);
			});

			test("every pair is max one set win from each other", () => {
				for (const match of matches) {
					if (match.opponent2 === null) continue;

					const opponent1 = match.opponent1!.id as number;
					const opponent2 = match.opponent2.id as number;

					const opponent1Stats = bracket.standings.find(
						(s) => s.team.id === opponent1,
					)?.stats;
					const opponent2Stats = bracket.standings.find(
						(s) => s.team.id === opponent2,
					)?.stats;

					invariant(opponent1Stats, "Opponent 1 not found in standings");
					invariant(opponent2Stats, "Opponent 2 not found in standings");

					expect(
						Math.abs(opponent1Stats.setWins - opponent2Stats.setWins),
					).toBeLessThanOrEqual(1);
				}
			});
		});
	});

	describe("generateRound() with early advance", () => {
		const EARLY_ADVANCE_SETTINGS = { advanceThreshold: 2 };

		// 4 rounds & advance threshold of 2 means teams advance at 2 wins and are eliminated at 3 losses
		const bracket = () =>
			bracketWithFinishedRound({ seeding: [1, 2, 3, 4], roundCount: 4 });

		test("gives a bye to the only team left in the running", () => {
			const round = unwrap(
				Engine.generateRound(bracket(), {
					groupId: 0,
					standings: standingsOf([
						{ id: 1, setWins: 2, setLosses: 0 }, // advanced
						{ id: 2, setWins: 0, setLosses: 3 }, // eliminated
						{ id: 3, setWins: 0, setLosses: 3 }, // eliminated
						{ id: 4, setWins: 1, setLosses: 1 },
					]),
					settings: EARLY_ADVANCE_SETTINGS,
				}),
			);

			expect(round.matches).toEqual([
				{ number: 1, opponent1: { id: 4 }, opponent2: null },
			]);
		});

		test("generates no round if no team is left in the running", () => {
			const round = Engine.generateRound(bracket(), {
				groupId: 0,
				standings: standingsOf([
					{ id: 1, setWins: 2, setLosses: 0 },
					{ id: 2, setWins: 2, setLosses: 1 },
					{ id: 3, setWins: 0, setLosses: 3 },
					{ id: 4, setWins: 1, setLosses: 3 },
				]),
				settings: EARLY_ADVANCE_SETTINGS,
			});

			expect(round.ok).toBe(false);
		});
	});

	describe("generateRound()", () => {
		test("generates no round once every round has been played", () => {
			const round = Engine.generateRound(
				bracketWithFinishedRound({ seeding: [1, 2, 3, 4], roundCount: 1 }),
				{
					groupId: 0,
					standings: standingsOf([
						{ id: 1, setWins: 1, setLosses: 0 },
						{ id: 2, setWins: 1, setLosses: 0 },
						{ id: 3, setWins: 0, setLosses: 1 },
						{ id: 4, setWins: 0, setLosses: 1 },
					]),
					settings: null,
				},
			);

			expect(round.ok).toBe(false);
		});

		test("does not generate a new round while a match is still being played", () => {
			const data = bracketWithFinishedRound({
				seeding: [1, 2, 3, 4, 5],
				roundCount: 3,
			});
			data.match[1].winnerSide = null;

			const round = Engine.generateRound(data, {
				groupId: 0,
				standings: standingsOf([
					{ id: 1, setWins: 1, setLosses: 0 },
					{ id: 2, setWins: 0, setLosses: 0 },
					{ id: 3, setWins: 0, setLosses: 1 },
					{ id: 4, setWins: 0, setLosses: 0 },
					{ id: 5, setWins: 1, setLosses: 0 },
				]),
				settings: null,
			});

			expect(round.ok).toBe(false);
		});

		test("puts the new matches in the round right after the last played one", () => {
			const data = bracketWithFinishedRound({
				seeding: [1, 2, 3, 4],
				roundCount: 4,
			});

			const round = unwrap(
				Engine.generateRound(data, {
					groupId: 0,
					standings: standingsOf([
						{ id: 1, setWins: 1, setLosses: 0 },
						{ id: 2, setWins: 1, setLosses: 0 },
						{ id: 3, setWins: 0, setLosses: 1 },
						{ id: 4, setWins: 0, setLosses: 1 },
					]),
					settings: null,
				}),
			);

			expect(data.round.find((r) => r.id === round.roundId)?.number).toBe(2);
		});

		test("does not give a second bye to a team that already had one", () => {
			// round 1: 1-3, 2-4, 5 bye, round 2: 1-2, 3-5, 4 bye
			// teams 4 and 5 are at the bottom of the standings but both already had their bye
			const data = bracketWithFinishedRound({
				seeding: [1, 2, 3, 4, 5],
				roundCount: 4,
			});
			data.match.push(
				...finishedRound(1, [
					[1, 2],
					[3, 5],
					[4, null],
				]),
			);
			const standings = standingsOf([
				{ id: 1, setWins: 2, setLosses: 0 },
				{ id: 2, setWins: 1, setLosses: 1 },
				{ id: 3, setWins: 1, setLosses: 1 },
				{ id: 4, setWins: 0, setLosses: 1 },
				{ id: 5, setWins: 0, setLosses: 1 },
			]);

			for (let i = 0; i < 20; i++) {
				const round = unwrap(
					Engine.generateRound(data, { groupId: 0, standings, settings: null }),
				);

				const bye = round.matches.find((match) => match.opponent2 === null);

				expect([2, 3]).toContain(bye?.opponent1?.id);
			}
		});

		test("pairs only the teams of the group the round is for", () => {
			const data = Swiss.create({
				seeding: [1, 2, 3, 4, 5, 6, 7, 8],
				settings: { groupCount: 2, roundCount: 3 },
			});
			for (const match of data.match) {
				match.winnerSide = "opponent1";
			}

			const round = unwrap(
				Engine.generateRound(data, {
					groupId: 0,
					standings: standingsOf(
						[1, 2, 3, 4, 5, 6, 7, 8].map((id) => ({
							id,
							setWins: id <= 4 ? 1 : 0,
							setLosses: id <= 4 ? 0 : 1,
						})),
					),
					settings: null,
				}),
			);

			const pairedTeams = round.matches
				.flatMap((match) => [match.opponent1?.id, match.opponent2?.id])
				.sort((a, b) => a! - b!);

			expect(pairedTeams).toEqual([1, 3, 5, 7]);
		});
	});

	describe("groupHasActiveTeams()", () => {
		const data = () =>
			bracketWithFinishedRound({ seeding: [1, 2, 3, 4], roundCount: 3 });

		test.each([
			{ droppedOut: [1, 2, 3, 4], expected: false, why: "everyone dropped" },
			{ droppedOut: [1, 2, 3], expected: true, why: "one team left" },
		])("$why", ({ droppedOut, expected }) => {
			const standings = [1, 2, 3, 4].map((id) => ({
				team: { id, droppedOut: droppedOut.includes(id) },
				stats: { setWins: 0, setLosses: 0 },
			}));

			expect(
				Engine.groupHasActiveTeams(data(), {
					groupId: 0,
					standings,
					settings: null,
				}),
			).toBe(expected);
		});
	});

	describe("generateRound() floats", () => {
		// round 1: 1-4, 2-5, 3-6, round 2: 5-1, 2-3, 4-6 (opponent1 always wins)
		// leaves 2 alone at two wins and 6 alone at zero wins, 1 and 5 having floated in round 2
		const bracketAfterTwoRounds = () => {
			const data = bracketWithFinishedRound({
				seeding: [1, 2, 3, 4, 5, 6],
				roundCount: 3,
			});
			data.match.push(
				...finishedRound(1, [
					[5, 1],
					[2, 3],
					[4, 6],
				]),
			);

			return data;
		};

		const standings = standingsOf([
			{ id: 1, setWins: 1, setLosses: 1 },
			{ id: 2, setWins: 2, setLosses: 0 },
			{ id: 3, setWins: 1, setLosses: 1 },
			{ id: 4, setWins: 1, setLosses: 1 },
			{ id: 5, setWins: 1, setLosses: 1 },
			{ id: 6, setWins: 0, setLosses: 2 },
		]);

		test("floats a team down that has not floated before", () => {
			// 2 can float down to 1 or 4 without a rematch, only 1 has floated before
			for (let i = 0; i < 20; i++) {
				const round = unwrap(
					Engine.generateRound(bracketAfterTwoRounds(), {
						groupId: 0,
						standings,
						settings: null,
					}),
				);

				const pairs = round.matches.map((match) => ({
					opponentOne: match.opponent1!.id as number,
					opponentTwo: match.opponent2?.id ?? null,
				}));

				expect(includesPair(pairs, 2, 4)).toBe(true);
			}
		});
	});

	const PAIR_UP_SEEDS = ["swiss-1-2", "swiss-7-3", "swiss-42-5"];

	const PAIR_UP_TEST_CASES = [
		RUSH_WEEKEND_3,
		LOW_INK_AUGUST_2025,
		LOW_INK_AUGUST_2026_ROUND_3,
	];

	describe("countFloats()", () => {
		test("counts both teams of a match between different scores, every round", () => {
			const floats = Swiss.countFloats([
				...finishedRound(0, [
					[1, 2],
					[3, 4],
				]),
				...finishedRound(1, [
					[1, 4],
					[3, 2],
				]),
				...finishedRound(2, [
					[1, 3],
					[2, 4],
				]),
			]);

			expect(floats).toEqual(
				new Map([
					[1, 1],
					[2, 1],
					[3, 1],
					[4, 1],
				]),
			);
		});

		test("counts a bye as a win and not as a float", () => {
			const floats = Swiss.countFloats([
				...finishedRound(0, [
					[1, 2],
					[3, null],
				]),
				...finishedRound(1, [
					[1, 3],
					[2, null],
				]),
			]);

			expect(floats).toEqual(new Map());
		});

		test("does not count a bye given to a team that is ahead as a float", () => {
			const floats = Swiss.countFloats([
				...finishedRound(0, [
					[1, 2],
					[3, 4],
					[5, null],
				]),
				...finishedRound(1, [
					[1, 3],
					[2, 4],
					[5, null],
				]),
			]);

			expect(floats).toEqual(new Map());
		});

		test("counts a win of the second team toward its score", () => {
			const roundOne = finishedRound(0, [
				[1, 2],
				[3, 4],
			]);
			roundOne[0].winnerSide = "opponent2";

			// 2 and 3 both won their first match, so they meet as equals
			const floats = Swiss.countFloats([
				...roundOne,
				...finishedRound(1, [
					[2, 3],
					[1, 4],
				]),
			]);

			expect(floats).toEqual(new Map());
		});
	});

	describe("pairUp()", () => {
		const pairUpWithSeeds = (players: Parameters<typeof Swiss.pairUp>[0]) =>
			PAIR_UP_SEEDS.map((seed) => Swiss.pairUp(players, { seed }));

		test.for(PAIR_UP_TEST_CASES)(
			"all teams have matches (pair up test cases idx %#)",
			(testCase) => {
				for (const result of pairUpWithSeeds(testCase)) {
					const inputTeams = testCase
						.map((team) => team.id)
						.sort((a, b) => a - b);
					const resultTeams = result
						.flatMap((match) => [match.opponentOne, match.opponentTwo])
						.filter((val) => val !== null)
						.sort((a, b) => a - b);

					expect(inputTeams).toEqual(resultTeams);
				}
			},
		);

		test.for(PAIR_UP_TEST_CASES)(
			"every pair is max one set win from each other (pair up test cases idx %#)",
			(testCase) => {
				for (const result of pairUpWithSeeds(testCase)) {
					for (const match of result) {
						if (match.opponentOne === null || match.opponentTwo === null)
							continue;

						const opponentOneScore = testCase.find(
							(t) => t.id === match.opponentOne,
						)!.score;
						const opponentTwoScore = testCase.find(
							(t) => t.id === match.opponentTwo,
						)!.score;

						expect(
							Math.abs(opponentOneScore - opponentTwoScore),
							`Teams ${match.opponentOne} and ${match.opponentTwo} have too large score difference (${opponentOneScore} vs ${opponentTwoScore})`,
						).toBeLessThanOrEqual(1);
					}
				}
			},
		);

		test.for(PAIR_UP_TEST_CASES)(
			"matches perfect records against each other as much as possible (pair up test cases idx %#)",
			(testCase) => {
				for (const result of pairUpWithSeeds(testCase)) {
					const maxScore = testCase.reduce(
						(max, team) => Math.max(max, team.score),
						0,
					);
					const perfectRecordsCount = testCase.filter(
						(team) => team.score === maxScore,
					).length;

					let perfectRecordsPlayingEachOtherCount = 0;

					for (const match of result) {
						if (match.opponentOne === null || match.opponentTwo === null)
							continue;

						const oneIsPerfectScore = testCase.some(
							(team) =>
								team.id === match.opponentOne && team.score === maxScore,
						);
						const twoIsPerfectScore = testCase.some(
							(team) =>
								team.id === match.opponentTwo && team.score === maxScore,
						);

						if (oneIsPerfectScore && twoIsPerfectScore) {
							perfectRecordsPlayingEachOtherCount++;
						}
					}

					expect(perfectRecordsPlayingEachOtherCount).toBe(
						Math.floor(perfectRecordsCount / 2),
					);
				}
			},
		);

		test.for(PAIR_UP_TEST_CASES)(
			"generates max one bye (pair up test cases idx %#)",
			(testCase) => {
				for (const result of pairUpWithSeeds(testCase)) {
					let byes = 0;
					for (const match of result) {
						if (match.opponentOne === null || match.opponentTwo === null)
							byes++;
					}

					expect(byes).toBeLessThanOrEqual(1);
				}
			},
		);

		test("pairs the same teams the same way whatever order they are given in", () => {
			const players = Array.from({ length: 16 }, (_, idx) => ({
				id: idx + 1,
				score: idx < 8 ? 1 : 0,
				avoid: [idx < 8 ? idx + 9 : idx - 7],
			}));
			const normalized = (pairs: ReturnType<typeof Swiss.pairUp>) =>
				pairs
					.map((pair) =>
						[pair.opponentOne, pair.opponentTwo ?? -1]
							.toSorted((a, b) => a - b)
							.join("-"),
					)
					.toSorted((a, b) => a.localeCompare(b))
					.join(" ");

			expect(
				normalized(Swiss.pairUp(players.toReversed(), { seed: "swiss-1-2" })),
			).toBe(normalized(Swiss.pairUp(players, { seed: "swiss-1-2" })));
		});

		test("pairs a round the same way every time for the same seed", () => {
			const pairings = Array.from({ length: 5 }, () =>
				Swiss.pairUp(LOW_INK_AUGUST_2026_ROUND_3, { seed: "swiss-1-3" }),
			);

			for (const pairing of pairings) {
				expect(pairing).toEqual(pairings[0]);
			}
		});

		test("gives a bye to a lone team", () => {
			expect(
				Swiss.pairUp([{ id: 1, score: 2, avoid: [] }], { seed: "test" }),
			).toEqual([{ opponentOne: 1, opponentTwo: null }]);
		});

		test("pairs two teams against each other", () => {
			expect(
				Swiss.pairUp(
					[
						{ id: 1, score: 1, avoid: [] },
						{ id: 2, score: 1, avoid: [] },
					],
					{ seed: "test" },
				),
			).toEqual([{ opponentOne: 1, opponentTwo: 2 }]);
		});

		test("pairs two of three teams and gives the third a bye", () => {
			const result = Swiss.pairUp(
				[
					{ id: 1, score: 1, avoid: [] },
					{ id: 2, score: 1, avoid: [] },
					{ id: 3, score: 0, avoid: [] },
				],
				{ seed: "test" },
			);

			expect(result).toHaveLength(2);
			expect(
				result
					.flatMap((match) => [match.opponentOne, match.opponentTwo])
					.filter((id) => id !== null)
					.sort((a, b) => a! - b!),
			).toEqual([1, 2, 3]);
			expect(result.filter((match) => match.opponentTwo === null)).toHaveLength(
				1,
			);
		});

		test("replays if a rematch free pairing does not exist for every team", () => {
			// only 1 & 2 have not played each other yet
			const result = Swiss.pairUp(
				[
					{ id: 1, score: 1, avoid: [3, 4] },
					{ id: 2, score: 1, avoid: [3, 4] },
					{ id: 3, score: 1, avoid: [1, 2, 4] },
					{ id: 4, score: 1, avoid: [1, 2, 3] },
				],
				{ seed: "test" },
			);

			expect(result).toHaveLength(2);
			expect(includesPair(result, 1, 2)).toBe(true);
			expect(includesPair(result, 3, 4)).toBe(true);
		});

		test("prefers replaying teams that have met the fewest times", () => {
			// everyone has played everyone, but 1 & 2 have already played twice
			const result = Swiss.pairUp(
				[
					{ id: 1, score: 1, avoid: [2, 2, 3, 4] },
					{ id: 2, score: 1, avoid: [1, 1, 3, 4] },
					{ id: 3, score: 1, avoid: [1, 2, 4] },
					{ id: 4, score: 1, avoid: [1, 2, 3] },
				],
				{ seed: "test" },
			);

			expect(includesPair(result, 1, 2)).toBe(false);
		});

		test("floats teams that have floated the fewest times", () => {
			// one of the 1 win teams has to play the 0 win team, team 1 has floated before
			for (let i = 0; i < 20; i++) {
				const result = Swiss.pairUp(
					[
						{ id: 1, score: 1, avoid: [], floats: 1 },
						{ id: 2, score: 1, avoid: [] },
						{ id: 3, score: 1, avoid: [] },
						{ id: 4, score: 0, avoid: [] },
					],
					{ seed: `floats-${i}` },
				);

				expect(includesPair(result, 1, 4)).toBe(false);
			}
		});

		test("prefers giving the bye to the lowest standing team without a previous bye", () => {
			// five team swiss entering round 4: teams 3, 4 and 5 have already had a
			// bye, team 3 in the round right before this one. Teams 1 and 2 have not,
			// and a rematch free pairing where team 2 (the lowest standing team
			// without a previous bye) gets the bye exists: 1-4, 3-5
			const result = Swiss.pairUp(
				[
					{ id: 1, score: 3, avoid: [3, 5, 2] },
					{ id: 2, score: 2, avoid: [4, 3, 1] },
					{ id: 4, score: 2, avoid: [2, 5], receivedBye: true },
					{ id: 3, score: 1, avoid: [1, 2], receivedBye: true },
					{ id: 5, score: 1, avoid: [1, 4], receivedBye: true },
				],
				{ seed: "test" },
			);

			const bye = result.find((match) => match.opponentTwo === null);

			expect(bye?.opponentOne).toBe(2);
		});

		test("gives the bye to the lowest score group even when byeing a top group team would keep every pairing within its score group", () => {
			// real state where the top score group had an odd size (7) while the
			// lower groups were even (16 and 6): byeing an undefeated team lets
			// every match stay within its score group, which the weights preferred:
			// live this gave the free win to the 2-0 top seed instead of a 0-2 team
			const result = Swiss.pairUp(LOW_INK_AUGUST_2026_ROUND_3, {
				seed: "test",
			});

			const bye = result.find((match) => match.opponentTwo === null);
			invariant(bye, "bye not found");

			const byeTeam = LOW_INK_AUGUST_2026_ROUND_3.find(
				(team) => team.id === bye.opponentOne,
			);

			expect(byeTeam?.score).toBe(0);
		});
	});

	describe("calculateTeamStatus()", () => {
		test("returns 'advanced' when team has enough wins", () => {
			expect(
				Swiss.calculateTeamStatus({
					wins: 3,
					losses: 0,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("advanced");
			expect(
				Swiss.calculateTeamStatus({
					wins: 3,
					losses: 1,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("advanced");
			expect(
				Swiss.calculateTeamStatus({
					wins: 4,
					losses: 1,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("advanced");
		});

		test("returns 'eliminated' when team has too many losses", () => {
			expect(
				Swiss.calculateTeamStatus({
					wins: 0,
					losses: 3,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("eliminated");
			expect(
				Swiss.calculateTeamStatus({
					wins: 1,
					losses: 3,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("eliminated");
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 3,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("eliminated");
		});

		test("returns 'active' when team can still advance or be eliminated", () => {
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 2,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("active");
			expect(
				Swiss.calculateTeamStatus({
					wins: 1,
					losses: 1,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("active");
			expect(
				Swiss.calculateTeamStatus({
					wins: 0,
					losses: 0,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("active");
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 1,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("active");
		});

		test("handles different tournament configurations", () => {
			// 4-round tournament with advance threshold 2
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 0,
					advanceThreshold: 2,
					roundCount: 4,
				}),
			).toBe("advanced");
			expect(
				Swiss.calculateTeamStatus({
					wins: 0,
					losses: 3,
					advanceThreshold: 2,
					roundCount: 4,
				}),
			).toBe("eliminated");
			expect(
				Swiss.calculateTeamStatus({
					wins: 1,
					losses: 2,
					advanceThreshold: 2,
					roundCount: 4,
				}),
			).toBe("active");

			// 6-round tournament with advance threshold 4
			expect(
				Swiss.calculateTeamStatus({
					wins: 4,
					losses: 1,
					advanceThreshold: 4,
					roundCount: 6,
				}),
			).toBe("advanced");
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 3,
					advanceThreshold: 4,
					roundCount: 6,
				}),
			).toBe("eliminated");
			expect(
				Swiss.calculateTeamStatus({
					wins: 3,
					losses: 2,
					advanceThreshold: 4,
					roundCount: 6,
				}),
			).toBe("active");
		});

		test("handles edge cases correctly", () => {
			// Team reaches advance threshold exactly
			expect(
				Swiss.calculateTeamStatus({
					wins: 3,
					losses: 2,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("advanced");

			// Team reaches elimination threshold exactly
			expect(
				Swiss.calculateTeamStatus({
					wins: 2,
					losses: 3,
					advanceThreshold: 3,
					roundCount: 5,
				}),
			).toBe("eliminated");

			// Tournament where advance threshold equals round count
			expect(
				Swiss.calculateTeamStatus({
					wins: 3,
					losses: 0,
					advanceThreshold: 3,
					roundCount: 3,
				}),
			).toBe("advanced");
			expect(
				Swiss.calculateTeamStatus({
					wins: 0,
					losses: 3,
					advanceThreshold: 3,
					roundCount: 3,
				}),
			).toBe("eliminated");
		});
	});

	describe("Threshold validation utilities", () => {
		describe("maxAdvanceThreshold()", () => {
			test("calculates maximum advance threshold correctly", () => {
				expect(Swiss.maxAdvanceThreshold({ roundCount: 3 })).toBe(3); // ceil(3/2) + 1 = 2 + 1 = 3
				expect(Swiss.maxAdvanceThreshold({ roundCount: 4 })).toBe(3); // ceil(4/2) + 1 = 2 + 1 = 3
				expect(Swiss.maxAdvanceThreshold({ roundCount: 5 })).toBe(4); // ceil(5/2) + 1 = 3 + 1 = 4
				expect(Swiss.maxAdvanceThreshold({ roundCount: 6 })).toBe(4); // ceil(6/2) + 1 = 3 + 1 = 4
				expect(Swiss.maxAdvanceThreshold({ roundCount: 7 })).toBe(5); // ceil(7/2) + 1 = 4 + 1 = 5
			});
		});

		describe("isValidAdvanceThreshold()", () => {
			test("validates correct thresholds", () => {
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 5, advanceThreshold: 3 }),
				).toBe(true);
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 4, advanceThreshold: 2 }),
				).toBe(true);
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 6, advanceThreshold: 4 }),
				).toBe(true);
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 3, advanceThreshold: 2 }),
				).toBe(true);
			});

			test("rejects invalid thresholds", () => {
				// Threshold too high
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 5, advanceThreshold: 5 }),
				).toBe(false); // equals round count
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 5, advanceThreshold: 6 }),
				).toBe(false); // exceeds round count

				// Threshold too low
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 5, advanceThreshold: 0 }),
				).toBe(false);
				expect(
					Swiss.isValidAdvanceThreshold({
						roundCount: 3,
						advanceThreshold: -1,
					}),
				).toBe(false);
			});

			test("handles edge cases", () => {
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 3, advanceThreshold: 2 }),
				).toBe(true); // minimum valid
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount: 5, advanceThreshold: 4 }),
				).toBe(true); // maximum valid for 5 rounds
			});
		});

		describe("validAdvanceThresholdOptions()", () => {
			test("returns correct options for different round counts", () => {
				expect(Swiss.validAdvanceThresholdOptions({ roundCount: 3 })).toEqual([
					2, 3,
				]);
				expect(Swiss.validAdvanceThresholdOptions({ roundCount: 5 })).toEqual([
					2, 3, 4,
				]);
				expect(Swiss.validAdvanceThresholdOptions({ roundCount: 8 })).toEqual([
					2, 3, 4, 5,
				]);
			});

			test("handles minimal round counts", () => {
				expect(Swiss.validAdvanceThresholdOptions({ roundCount: 2 })).toEqual([
					2,
				]);
				expect(Swiss.validAdvanceThresholdOptions({ roundCount: 1 })).toEqual([
					2,
				]);
			});

			test("includes thresholds up to the calculated maximum for large round counts", () => {
				const roundCount = 9;
				const max = Swiss.maxAdvanceThreshold({ roundCount });

				expect(Swiss.validAdvanceThresholdOptions({ roundCount })).toContain(
					max,
				);
				expect(
					Swiss.isValidAdvanceThreshold({ roundCount, advanceThreshold: max }),
				).toBe(true);
			});
		});
	});
});

function includesPair(
	result: Array<{ opponentOne: number; opponentTwo: number | null }>,
	one: number,
	two: number,
) {
	return result.some(
		(match) =>
			(match.opponentOne === one && match.opponentTwo === two) ||
			(match.opponentOne === two && match.opponentTwo === one),
	);
}

function bracketWithFinishedRound(args: {
	seeding: number[];
	roundCount: number;
}) {
	const data = Swiss.create({
		seeding: args.seeding,
		settings: { groupCount: 1, roundCount: args.roundCount },
	});

	for (const match of data.match) {
		match.winnerSide = "opponent1";
	}

	return data;
}

/** Opponent 1 wins every match, a null opponent 2 is a bye */
function finishedRound(
	roundId: number,
	pairs: Array<[number, number | null]>,
): MatchData[] {
	return pairs.map(([one, two], idx) => ({
		id: roundId * 100 + idx,
		groupId: 0,
		stageId: 0,
		roundId,
		number: idx + 1,
		opponent1: { id: one },
		opponent2: two === null ? null : { id: two },
		winnerSide: two === null ? null : "opponent1",
	}));
}

function standingsOf(
	records: Array<{ id: number; setWins: number; setLosses: number }>,
) {
	return records.map((record) => ({
		team: { id: record.id },
		stats: { setWins: record.setWins, setLosses: record.setLosses },
	}));
}
