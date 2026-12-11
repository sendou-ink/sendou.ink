import { describe, expect, test } from "vitest";
import {
	matchesOfRound,
	playedOut,
	playedWhile,
	reportWinner,
	teamIds,
} from "../tests/bracket-fixtures";
import { createResolved } from "./create";
import {
	eliminationRoundCounts,
	losersRoundOfWinnersRound,
	unneededBracketResetMatchIds,
} from "./elimination-rounds";
import type { BracketData, Side, StageSettings } from "./types";

describe("eliminationRoundCounts", () => {
	test.each([
		{
			why: "two teams",
			type: "double_elimination",
			teamCount: 2,
			settings: {},
			expected: { winners: 1, losers: 0 },
		},
		{
			why: "eight teams",
			type: "double_elimination",
			teamCount: 8,
			settings: {},
			expected: { winners: 3, losers: 4 },
		},
		{
			why: "BYEs fill the first round",
			type: "double_elimination",
			teamCount: 5,
			settings: {},
			expected: { winners: 3, losers: 4 },
		},
		{
			why: "skipped rounds still count",
			type: "double_elimination",
			teamCount: 8,
			settings: { skippedRounds: ["WB_FINALS", "LB_SEMIS", "LB_FINALS"] },
			expected: { winners: 3, losers: 4 },
		},
	] as const)("$why", ({ type, teamCount, settings, expected }) => {
		const data = createResolved({
			type,
			seeding: Array.from({ length: teamCount }, (_, i) => i + 1),
			settings: settings as StageSettings,
		});

		expect(eliminationRoundCounts(data, data.group[0].id)).toEqual(expected);
	});

	test("counts the skipped rounds of single elimination", () => {
		const data = createResolved({
			type: "single_elimination",
			seeding: Array.from({ length: 16 }, (_, i) => i + 1),
			settings: { skippedRounds: ["SEMIS", "FINALS"] },
		});

		expect(eliminationRoundCounts(data, data.group[0].id).winners).toBe(4);
	});

	test("is 0 for a group without rounds", () => {
		const data = createResolved({
			type: "single_elimination",
			seeding: [1, 2, 3, 4],
			settings: {},
		});

		expect(eliminationRoundCounts(data, -1)).toEqual({ winners: 0, losers: 0 });
	});
});

describe("losersRoundOfWinnersRound", () => {
	test.each([
		{ winnersRound: 1, losersRound: 1 },
		{ winnersRound: 2, losersRound: 2 },
		{ winnersRound: 3, losersRound: 4 },
		{ winnersRound: 4, losersRound: 6 },
	])(
		"winners round $winnersRound drops to losers round $losersRound",
		({ winnersRound, losersRound }) => {
			expect(losersRoundOfWinnersRound(winnersRound)).toBe(losersRound);
		},
	);
});

describe("unneededBracketResetMatchIds", () => {
	const doubleElimination = (settings: StageSettings = {}) =>
		createResolved({
			type: "double_elimination",
			seeding: teamIds(8),
			settings,
		});
	const isFinals = (data: BracketData, roundId: number) =>
		data.round.some(
			(round) => round.id === roundId && round.section === "finals",
		);
	const playedToGrandFinals = (data: BracketData) =>
		playedWhile(data, (match, played) => !isFinals(played, match.roundId));
	const withGrandFinalsWonBy = (
		data: BracketData,
		winnerSide: Side,
		groupId?: number,
	) =>
		reportWinner(
			data,
			matchesOfRound(data, "finals", 1, groupId)[0].id,
			winnerSide,
		);
	const bracketResetId = (data: BracketData, groupId?: number) =>
		matchesOfRound(data, "finals", 2, groupId)[0].id;

	test("is the bracket reset once the winners bracket team won the grand finals", () => {
		const data = withGrandFinalsWonBy(
			playedToGrandFinals(doubleElimination()),
			"opponent1",
		);

		expect(unneededBracketResetMatchIds(data)).toEqual(
			new Set([bracketResetId(data)]),
		);
	});

	test.each([
		{
			why: "the bracket has just started",
			played: (data: BracketData) => data,
		},
		{ why: "the grand finals are undecided", played: playedToGrandFinals },
		{
			why: "the losers bracket team won the grand finals",
			played: (data: BracketData) =>
				withGrandFinalsWonBy(playedToGrandFinals(data), "opponent2"),
		},
		{
			why: "the bracket reset was played",
			played: (data: BracketData) =>
				reportWinner(
					withGrandFinalsWonBy(playedToGrandFinals(data), "opponent2"),
					bracketResetId(data),
					"opponent1",
				),
		},
	])("is empty when $why", ({ played }) => {
		expect(unneededBracketResetMatchIds(played(doubleElimination()))).toEqual(
			new Set(),
		);
	});

	test("is empty with the bracket reset skipped", () => {
		const data = playedOut(
			doubleElimination({ skippedRounds: ["BRACKET_RESET"] }),
		);

		expect(unneededBracketResetMatchIds(data)).toEqual(new Set());
	});

	test("goes by the grand finals of each group", () => {
		const created = doubleElimination({ groupCount: 2 });
		const [firstGroup, secondGroup] = created.group.map((group) => group.id);
		const data = withGrandFinalsWonBy(
			withGrandFinalsWonBy(
				playedToGrandFinals(created),
				"opponent1",
				firstGroup,
			),
			"opponent2",
			secondGroup,
		);

		expect(unneededBracketResetMatchIds(data)).toEqual(
			new Set([bracketResetId(data, firstGroup)]),
		);
	});

	test("is empty for single elimination with a third place match", () => {
		const data = playedOut(
			createResolved({
				type: "single_elimination",
				seeding: teamIds(8),
				settings: { consolationFinal: true },
			}),
		);

		expect(unneededBracketResetMatchIds(data)).toEqual(new Set());
	});
});
