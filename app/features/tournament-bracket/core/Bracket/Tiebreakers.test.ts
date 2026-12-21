import { describe, expect, test } from "vitest";
import * as Tiebreakers from "./Tiebreakers";

const statsWith = (
	overrides: Partial<Parameters<typeof Tiebreakers.compare>[1]>,
): Parameters<typeof Tiebreakers.compare>[1] => ({
	setWins: 2,
	setLosses: 1,
	mapWins: 4,
	mapLosses: 2,
	winsAgainstTied: 0,
	...overrides,
});

describe("Tiebreakers.compare", () => {
	test.each([
		{ name: "ROUND_ROBIN", tiebreakers: Tiebreakers.forStage("round_robin") },
		{ name: "SWISS", tiebreakers: Tiebreakers.forStage("swiss") },
	])("$name ranks more map wins above fewer map losses", ({ tiebreakers }) => {
		const moreMapWins = statsWith({ mapWins: 5, mapLosses: 3 });
		const fewerMapLosses = statsWith({ mapWins: 4, mapLosses: 1 });

		expect(
			Tiebreakers.compare(tiebreakers, moreMapWins, fewerMapLosses),
		).toBeLessThan(0);
	});

	test("keeps set record first when comparing teams with a custom order", () => {
		const moreSetWins = statsWith({ setWins: 3, mapWins: 2 });
		const moreMapWins = statsWith({ setWins: 2, mapWins: 5 });
		const tiebreakers = Tiebreakers.forStage("round_robin", [
			"MAP_RECORD",
			"WINS_AGAINST_TIED",
			"KNOCKOUTS",
		]);

		expect(
			Tiebreakers.compare(tiebreakers, moreMapWins, moreSetWins),
		).toBeGreaterThan(0);
	});

	test("uses fewer set losses as the primary tiebreaker when set wins are equal", () => {
		const fewerLosses = statsWith({ setWins: 2, setLosses: 1, mapWins: 1 });
		const moreLosses = statsWith({ setWins: 2, setLosses: 2, mapWins: 10 });

		expect(
			Tiebreakers.compare(
				Tiebreakers.forStage("round_robin"),
				moreLosses,
				fewerLosses,
			),
		).toBeGreaterThan(0);
	});

	test("appends missing and skips unsupported or repeated tiebreakers", () => {
		expect(
			Tiebreakers.orderableForStage("round_robin", [
				"MAP_RECORD",
				"MAP_RECORD",
				"SET_RECORD",
				"LOSSES_AGAINST_TIED",
			]).map(({ id }) => id),
		).toEqual(["MAP_RECORD", "WINS_AGAINST_TIED", "KNOCKOUTS"]);
	});

	test("always places set record before the configurable tiebreakers", () => {
		expect(
			Tiebreakers.forStage("round_robin", [
				"MAP_RECORD",
				"WINS_AGAINST_TIED",
			]).map(({ id }) => id),
		).toEqual(["SET_RECORD", "MAP_RECORD", "WINS_AGAINST_TIED", "KNOCKOUTS"]);
	});
});

describe("Swiss tiebreaker formatting", () => {
	test.each([
		{
			label: "TB",
			why: "losses against tied as a negative number",
			stats: statsWith({ lossesAgainstTied: 2 }),
			expected: "-2",
		},
		{
			label: "OW%",
			why: "the opponents' set win percentage with two decimals",
			stats: statsWith({ opponentSetWinPercentage: 0.5 }),
			expected: "0.50",
		},
		{
			label: "OW%",
			why: "nothing for a missing opponents' set win percentage",
			stats: statsWith({}),
			expected: "",
		},
		{
			label: "OW% (M)",
			why: "the opponents' map win percentage with two decimals",
			stats: statsWith({ opponentMapWinPercentage: 0.6667 }),
			expected: "0.67",
		},
	])("the $label column shows $why", ({ label, stats, expected }) => {
		const tiebreaker = Tiebreakers.forStage("swiss").find(
			(candidate) => candidate.label === label,
		)!;

		expect(tiebreaker.format(stats)).toBe(expected);
	});
});
