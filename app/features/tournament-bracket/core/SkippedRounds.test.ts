import { describe, expect, test } from "vitest";
import type { SkippableRound } from "~/db/tables-json";
import type { RoundSection } from "./engine/types";
import * as SkippedRounds from "./SkippedRounds";

describe("SkippedRounds.prerequisitesOf", () => {
	test.each<{ round: SkippableRound; expected: SkippableRound[] }>([
		{ round: "SEMIS", expected: [] },
		{ round: "FINALS", expected: ["SEMIS"] },
		{ round: "THIRD_PLACE_MATCH", expected: ["SEMIS"] },
		{ round: "WB_FINALS", expected: [] },
		{ round: "LB_SEMIS", expected: [] },
		{ round: "LB_FINALS", expected: ["WB_FINALS", "LB_SEMIS"] },
		{
			round: "GRAND_FINALS",
			expected: ["WB_FINALS", "LB_SEMIS", "LB_FINALS"],
		},
		{
			round: "BRACKET_RESET",
			expected: ["WB_FINALS", "LB_SEMIS", "LB_FINALS", "GRAND_FINALS"],
		},
	])("$round needs $expected", ({ round, expected }) => {
		expect(SkippedRounds.prerequisitesOf(round)).toEqual(expected);
	});
});

describe("SkippedRounds.withSkipped", () => {
	test.each<{
		why: string;
		type: "single_elimination" | "double_elimination";
		skipped: SkippableRound[];
		round: SkippableRound;
		expected: SkippableRound[];
	}>([
		{
			why: "a round nothing depends on is skipped alone",
			type: "single_elimination",
			skipped: [],
			round: "THIRD_PLACE_MATCH",
			expected: ["THIRD_PLACE_MATCH"],
		},
		{
			why: "skipping the semis skips the rounds they feed",
			type: "single_elimination",
			skipped: [],
			round: "SEMIS",
			expected: ["SEMIS", "FINALS", "THIRD_PLACE_MATCH"],
		},
		{
			why: "skipping the grand finals skips the bracket reset",
			type: "double_elimination",
			skipped: [],
			round: "GRAND_FINALS",
			expected: ["GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "skipping the losers semis leaves the winners finals played",
			type: "double_elimination",
			skipped: [],
			round: "LB_SEMIS",
			expected: ["LB_SEMIS", "LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "skipping the winners finals leaves the losers semis played",
			type: "double_elimination",
			skipped: [],
			round: "WB_FINALS",
			expected: ["WB_FINALS", "LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "rounds skipped earlier are kept, in play order",
			type: "double_elimination",
			skipped: ["GRAND_FINALS", "BRACKET_RESET"],
			round: "LB_FINALS",
			expected: ["LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "a round skipped already is not listed twice",
			type: "double_elimination",
			skipped: ["BRACKET_RESET"],
			round: "BRACKET_RESET",
			expected: ["BRACKET_RESET"],
		},
	])("$why", ({ type, skipped, round, expected }) => {
		expect(SkippedRounds.withSkipped(type, skipped, round)).toEqual(expected);
	});
});

describe("SkippedRounds.withPlayed", () => {
	test.each<{
		why: string;
		type: "single_elimination" | "double_elimination";
		skipped: SkippableRound[];
		round: SkippableRound;
		expected: SkippableRound[];
	}>([
		{
			why: "playing the finals plays the semis, the third place match stays skipped",
			type: "single_elimination",
			skipped: ["SEMIS", "FINALS", "THIRD_PLACE_MATCH"],
			round: "FINALS",
			expected: ["THIRD_PLACE_MATCH"],
		},
		{
			why: "playing the semis leaves the rounds they feed skipped",
			type: "single_elimination",
			skipped: ["SEMIS", "FINALS", "THIRD_PLACE_MATCH"],
			round: "SEMIS",
			expected: ["FINALS", "THIRD_PLACE_MATCH"],
		},
		{
			why: "playing the grand finals plays every round leading to them",
			type: "double_elimination",
			skipped: [
				"WB_FINALS",
				"LB_SEMIS",
				"LB_FINALS",
				"GRAND_FINALS",
				"BRACKET_RESET",
			],
			round: "GRAND_FINALS",
			expected: ["BRACKET_RESET"],
		},
		{
			why: "playing the losers finals plays the winners finals and losers semis",
			type: "double_elimination",
			skipped: [
				"WB_FINALS",
				"LB_SEMIS",
				"LB_FINALS",
				"GRAND_FINALS",
				"BRACKET_RESET",
			],
			round: "LB_FINALS",
			expected: ["GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "playing a round that was not skipped changes nothing",
			type: "double_elimination",
			skipped: ["BRACKET_RESET"],
			round: "LB_SEMIS",
			expected: ["BRACKET_RESET"],
		},
	])("$why", ({ type, skipped, round, expected }) => {
		expect(SkippedRounds.withPlayed(type, skipped, round)).toEqual(expected);
	});
});

describe("SkippedRounds.isValid", () => {
	test.each<{
		why: string;
		type: "single_elimination" | "double_elimination";
		skipped: SkippableRound[];
		expected: boolean;
	}>([
		{
			why: "nothing skipped",
			type: "double_elimination",
			skipped: [],
			expected: true,
		},
		{
			why: "a round with its dependents",
			type: "double_elimination",
			skipped: ["LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
			expected: true,
		},
		{
			why: "a round without a round depending on it",
			type: "double_elimination",
			skipped: ["LB_FINALS", "BRACKET_RESET"],
			expected: false,
		},
		{
			why: "the semis without the finals",
			type: "single_elimination",
			skipped: ["SEMIS", "THIRD_PLACE_MATCH"],
			expected: false,
		},
		{
			why: "a round of the other bracket type",
			type: "single_elimination",
			skipped: ["BRACKET_RESET"],
			expected: false,
		},
	])("$why: $expected", ({ type, skipped, expected }) => {
		expect(SkippedRounds.isValid(type, skipped)).toBe(expected);
	});
});

describe("SkippedRounds.normalized", () => {
	test.each<{
		why: string;
		type: "single_elimination" | "double_elimination";
		skipped: SkippableRound[] | undefined;
		expected: SkippableRound[];
	}>([
		{
			why: "nothing saved",
			type: "double_elimination",
			skipped: undefined,
			expected: [],
		},
		{
			why: "dependents are added, in play order",
			type: "double_elimination",
			skipped: ["LB_SEMIS"],
			expected: ["LB_SEMIS", "LB_FINALS", "GRAND_FINALS", "BRACKET_RESET"],
		},
		{
			why: "rounds of the other bracket type are left out",
			type: "single_elimination",
			skipped: ["GRAND_FINALS", "THIRD_PLACE_MATCH"],
			expected: ["THIRD_PLACE_MATCH"],
		},
	])("$why", ({ type, skipped, expected }) => {
		expect(SkippedRounds.normalized(type, skipped)).toEqual(expected);
	});
});

describe("SkippedRounds.skippedRoundNumbers", () => {
	test.each<{
		why: string;
		type: "single_elimination" | "double_elimination";
		section: RoundSection;
		roundCount: number;
		skipped: SkippableRound[];
		expected: number[];
	}>([
		{
			why: "the finals are the last winners round",
			type: "single_elimination",
			section: "winners",
			roundCount: 4,
			skipped: ["FINALS"],
			expected: [4],
		},
		{
			why: "skipped semis take the finals with them",
			type: "single_elimination",
			section: "winners",
			roundCount: 4,
			skipped: ["SEMIS"],
			expected: [3, 4],
		},
		{
			why: "the third place match is the only round of its section",
			type: "single_elimination",
			section: "finals",
			roundCount: 1,
			skipped: ["THIRD_PLACE_MATCH"],
			expected: [1],
		},
		{
			why: "a bracket too small to have semis skips no round below the first",
			type: "single_elimination",
			section: "winners",
			roundCount: 1,
			skipped: ["SEMIS"],
			expected: [1],
		},
		{
			why: "the losers semis and finals are the last two losers rounds",
			type: "double_elimination",
			section: "losers",
			roundCount: 4,
			skipped: ["LB_SEMIS"],
			expected: [3, 4],
		},
		{
			why: "skipped losers rounds leave the winners section whole",
			type: "double_elimination",
			section: "winners",
			roundCount: 3,
			skipped: ["LB_SEMIS"],
			expected: [],
		},
		{
			why: "the winners finals are the last winners round",
			type: "double_elimination",
			section: "winners",
			roundCount: 3,
			skipped: ["WB_FINALS"],
			expected: [3],
		},
		{
			why: "the bracket reset is the second finals round",
			type: "double_elimination",
			section: "finals",
			roundCount: 2,
			skipped: ["BRACKET_RESET"],
			expected: [2],
		},
		{
			why: "skipped grand finals take the bracket reset with them",
			type: "double_elimination",
			section: "finals",
			roundCount: 2,
			skipped: ["GRAND_FINALS"],
			expected: [1, 2],
		},
	])("$why", ({ type, section, roundCount, skipped, expected }) => {
		expect(
			[
				...SkippedRounds.skippedRoundNumbers({
					type,
					section,
					roundCount,
					skipped,
				}),
			].toSorted((a, b) => a - b),
		).toEqual(expected);
	});
});
