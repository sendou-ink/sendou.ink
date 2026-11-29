import { describe, expect, test } from "vitest";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { TournamentMapListMap } from "~/modules/tournament-map-list-generator/types";
import * as SetProgress from "./SetProgress";

const results = [
	{ winnerTeamId: 1, mode: "SZ", stageId: 1 },
	{ winnerTeamId: 2, mode: "TC", stageId: 2 },
	{ winnerTeamId: 1, mode: "RM", stageId: 3 },
] as const;

const progressAt = (resultCount: number, isSetOver = false) =>
	SetProgress.atResultCount({
		results: [...results],
		resultCount,
		teamIds: [1, 2],
		bracketScores: [2, 1],
		isSetOver,
		bracketWinner: isSetOver ? 0 : null,
		plannedMaps: [
			{ mode: "SZ", stageId: 1 },
			{ mode: "TC", stageId: 2 },
			{ mode: "RM", stageId: 3 },
			{ mode: "CB", stageId: 4 },
		],
		gameCount: 5,
	});

describe("SetProgress.atResultCount", () => {
	test("counts the score from the first results only", () => {
		expect(progressAt(2)).toEqual({
			resultCount: 2,
			scores: [1, 1],
			isOver: false,
			winner: null,
			gameNumber: 3,
			currentMap: { mode: "RM", stageId: 3 },
			games: [
				{ map: { mode: "SZ", stageId: 1 }, winner: 0 },
				{ map: { mode: "TC", stageId: 2 }, winner: 1 },
				{ map: { mode: "RM", stageId: 3 }, winner: null },
				{ map: { mode: "CB", stageId: 4 }, winner: null },
				{ map: null, winner: null },
			],
		});
	});

	test("takes the bracket's scores once every result is counted", () => {
		expect(
			SetProgress.atResultCount({
				results: [...results],
				resultCount: 3,
				teamIds: [1, 2],
				bracketScores: [0, 3],
				isSetOver: true,
				bracketWinner: 1,
				plannedMaps: [],
				gameCount: 5,
			}).scores,
		).toEqual([0, 3]);
	});

	test("shows the upcoming map after the last reported result", () => {
		expect(progressAt(3).currentMap).toEqual({ mode: "CB", stageId: 4 });
	});

	test("leaves the games the set ended before without a map", () => {
		expect(progressAt(3, true).games.slice(3)).toEqual([
			{ map: null, winner: null },
			{ map: null, winner: null },
		]);
	});

	test("is over only once the final result is counted", () => {
		expect(progressAt(2, true).isOver).toBe(false);
		expect(progressAt(3, true)).toMatchObject({
			isOver: true,
			gameNumber: 3,
			currentMap: null,
		});
	});

	test.each([
		{ why: "more than reported", resultCount: 10, expected: 3 },
		{ why: "negative", resultCount: -1, expected: 0 },
	])("caps a count that is $why", ({ resultCount, expected }) => {
		expect(progressAt(resultCount).resultCount).toBe(expected);
	});

	test.each([
		{ resultCount: 1, expected: [1, 0] },
		{ resultCount: 2, expected: [1, 1] },
	])(
		"gives each team its own wins with $resultCount of 3 results on air",
		({ resultCount, expected }) => {
			expect(
				SetProgress.atResultCount({
					results: [
						{ winnerTeamId: 2, mode: "SZ", stageId: 1 },
						{ winnerTeamId: 1, mode: "TC", stageId: 2 },
						{ winnerTeamId: 1, mode: "RM", stageId: 3 },
					],
					resultCount,
					teamIds: [2, 1],
					bracketScores: [1, 2],
					isSetOver: true,
					bracketWinner: 1,
					plannedMaps: [],
					gameCount: 3,
				}).scores,
			).toEqual(expected);
		},
	);

	test("shows a reported game not on air yet on the map it was played on, not the map list's", () => {
		const progress = SetProgress.atResultCount({
			results: [
				{ winnerTeamId: 1, mode: "SZ", stageId: 1 },
				{ winnerTeamId: 2, mode: "CB", stageId: 9 },
			],
			resultCount: 1,
			teamIds: [1, 2],
			bracketScores: [1, 1],
			isSetOver: false,
			bracketWinner: null,
			plannedMaps: [
				{ mode: "SZ", stageId: 1 },
				{ mode: "TC", stageId: 2 },
			],
			gameCount: 3,
		});

		expect(progress.currentMap).toEqual({ mode: "CB", stageId: 9 });
		expect(progress.games[1]).toEqual({
			map: { mode: "CB", stageId: 9 },
			winner: null,
		});
	});

	const winnerProgressWith = ({
		bracketScores,
		isSetOver,
		bracketWinner,
	}: {
		bracketScores: [number, number];
		isSetOver: boolean;
		bracketWinner: 0 | 1 | null;
	}) =>
		SetProgress.atResultCount({
			results: [],
			resultCount: 0,
			teamIds: [1, 2],
			bracketScores,
			isSetOver,
			bracketWinner,
			plannedMaps: [],
			gameCount: 3,
		});

	test.each([
		{
			why: "nobody while the set is going",
			bracketScores: [2, 0],
			isSetOver: false,
			bracketWinner: null,
			expected: null,
		},
		{
			why: "the first team ahead on maps",
			bracketScores: [2, 1],
			isSetOver: true,
			bracketWinner: 0,
			expected: 0,
		},
		{
			why: "the second team ahead on maps",
			bracketScores: [0, 2],
			isSetOver: true,
			bracketWinner: 1,
			expected: 1,
		},
		{
			why: "the team advanced by a forfeit while behind on maps",
			bracketScores: [0, 1],
			isSetOver: true,
			bracketWinner: 0,
			expected: 0,
		},
		{
			why: "the team advanced from a set ended at a tied score",
			bracketScores: [1, 1],
			isSetOver: true,
			bracketWinner: 1,
			expected: 1,
		},
		{
			why: "nobody from a play all tie",
			bracketScores: [2, 2],
			isSetOver: true,
			bracketWinner: null,
			expected: null,
		},
	] as const)(
		"the set's winner is $why",
		({ bracketScores, isSetOver, bracketWinner, expected }) => {
			expect(
				winnerProgressWith({
					bracketScores: [...bracketScores],
					isSetOver,
					bracketWinner,
				}).winner,
			).toBe(expected);
		},
	);
});

describe("SetProgress.mapsToPlay", () => {
	const mapList = (bannedBy: Array<number | undefined>) =>
		bannedBy.map(
			(bannedByTournamentTeamId, i): TournamentMapListMap => ({
				mode: "SZ",
				stageId: (i + 1) as 1,
				source: "TO",
				bannedByTournamentTeamId,
			}),
		);
	const ban2Turn = (list: TournamentMapListMap[]) =>
		PickBan.turnOf({
			matchId: 1,
			results: [],
			maps: { count: 3, type: "BEST_OF", pickBan: "BAN_2" },
			teams: [
				{ id: 100, seed: 2 },
				{ id: 200, seed: 1 },
			],
			mapList: list,
		});

	test.each([
		{ why: "no team has banned", bannedBy: [], expected: [] },
		{ why: "one team has banned", bannedBy: [200], expected: [] },
		{
			why: "both teams have banned",
			bannedBy: [undefined, 200, undefined, 100, undefined],
			expected: [1, 3, 5],
		},
	])("of a ban 2 set are $expected when $why", ({ bannedBy, expected }) => {
		const list = mapList([
			...bannedBy,
			...Array(5 - bannedBy.length).fill(undefined),
		]);

		expect(
			SetProgress.mapsToPlay({ mapList: list, turn: ban2Turn(list) }).map(
				(map) => map.stageId,
			),
		).toEqual(expected);
	});

	test("are the map list's while a team is to pick", () => {
		expect(
			SetProgress.mapsToPlay({
				mapList: mapList([undefined, undefined]),
				turn: { action: "PICK" },
			}),
		).toHaveLength(2);
	});
});

describe("SetProgress.liveResultCount", () => {
	test.each([
		{ why: "nothing taken yet", liveResults: null, expected: 3 },
		{
			why: "another match taken",
			liveResults: { matchId: 2, count: 1 },
			expected: 3,
		},
		{
			why: "this match taken",
			liveResults: { matchId: 1, count: 1 },
			expected: 1,
		},
		{
			why: "a result undone since",
			liveResults: { matchId: 1, count: 5 },
			expected: 3,
		},
	])("$why", ({ liveResults, expected }) => {
		expect(
			SetProgress.liveResultCount({ liveResults, matchId: 1, resultCount: 3 }),
		).toBe(expected);
	});
});

describe("SetProgress.gamesUntilDecided", () => {
	const bestOf5 = { count: 5, countType: "BEST_OF" } as const;
	const gamesWon = (...winners: Array<0 | 1 | null>) =>
		winners.map((winner) => ({ map: null, winner }));
	const progressWith = ({
		winners,
		gameNumber,
		isOver = false,
	}: {
		winners: Array<0 | 1 | null>;
		gameNumber: number;
		isOver?: boolean;
	}) => ({
		resultCount: winners.filter((winner) => winner !== null).length,
		scores: [0, 0] as [number, number],
		isOver,
		winner: null,
		gameNumber,
		currentMap: null,
		games: gamesWon(...winners),
	});

	test.each([
		{
			why: "the set is still open",
			progress: progressWith({
				winners: [0, 1, null, null, null],
				gameNumber: 3,
			}),
			currentWinner: 0 as const,
			expected: 5,
		},
		{
			why: "the game being played clinches the set",
			progress: progressWith({
				winners: [0, 0, null, null, null],
				gameNumber: 3,
			}),
			currentWinner: 0 as const,
			expected: 3,
		},
		{
			why: "the clinching result is reported",
			progress: progressWith({
				winners: [0, 1, 1, 1, null],
				gameNumber: 4,
				isOver: true,
			}),
			currentWinner: null,
			expected: 4,
		},
		{
			why: "an admin ended the set early",
			progress: progressWith({
				winners: [0, null, null, null, null],
				gameNumber: 1,
				isOver: true,
			}),
			currentWinner: null,
			expected: 1,
		},
		{
			why: "the game being played has no result yet",
			progress: progressWith({
				winners: [0, 0, null, null, null],
				gameNumber: 3,
			}),
			currentWinner: null,
			expected: 5,
		},
	])(
		"leaves $expected games when $why",
		({ progress, currentWinner, expected }) => {
			expect(
				SetProgress.gamesUntilDecided({
					progress,
					match: bestOf5,
					currentWinner,
				}),
			).toHaveLength(expected);
		},
	);

	test("keeps every game of a play all set", () => {
		expect(
			SetProgress.gamesUntilDecided({
				progress: progressWith({ winners: [0, 0, null], gameNumber: 3 }),
				match: { count: 3, countType: "PLAY_ALL" },
				currentWinner: 0,
			}),
		).toHaveLength(3);
	});
});
