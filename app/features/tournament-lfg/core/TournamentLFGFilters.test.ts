import { describe, expect, test } from "vitest";
import type { UserCardData } from "~/features/user-card/user-card-types";
import * as TournamentLFGFilters from "./TournamentLFGFilters";

const NO_FILTERS: TournamentLFGFilters.Filters = {
	weapons: [],
	plusTier: null,
	minDiv: null,
	maxDiv: null,
	minCurrentTier: null,
	maxCurrentTier: null,
	minPeakTier: null,
	maxPeakTier: null,
};

const STATS: TournamentLFGFilters.PlayerFilterStats = {
	plusTier: 2,
	div: "3",
	currentTier: "GOLD",
	peakTier: "DIAMOND",
	weaponIds: [10, 4001],
};

const NO_STATS: TournamentLFGFilters.PlayerFilterStats = {
	plusTier: null,
	div: null,
	currentTier: null,
	peakTier: null,
	weaponIds: [],
};

describe("TournamentLFGFilters.playerMatches", () => {
	test.each<{
		why: string;
		filters: Partial<TournamentLFGFilters.Filters>;
		stats?: TournamentLFGFilters.PlayerFilterStats;
		mode?: TournamentLFGFilters.MatchMode;
		expected: boolean;
	}>([
		{ why: "no filter active", filters: {}, expected: false },
		{ why: "weapon in pool", filters: { weapons: [4001] }, expected: true },
		{ why: "weapon not in pool", filters: { weapons: [20] }, expected: false },
		{ why: "plus tier above", filters: { plusTier: 3 }, expected: true },
		{ why: "plus tier same", filters: { plusTier: 2 }, expected: true },
		{ why: "plus tier below", filters: { plusTier: 1 }, expected: false },
		{
			why: "div in range",
			filters: { minDiv: "5", maxDiv: "X" },
			expected: true,
		},
		{ why: "div only min bound", filters: { minDiv: "3" }, expected: true },
		{ why: "div worse than min", filters: { minDiv: "2" }, expected: false },
		{ why: "div better than max", filters: { maxDiv: "4" }, expected: false },
		{
			why: "div range picked reversed",
			filters: { minDiv: "1", maxDiv: "5" },
			expected: true,
		},
		{
			why: "div outside a reversed range",
			filters: { minDiv: "1", maxDiv: "2" },
			expected: false,
		},
		{
			why: "tier range picked reversed",
			filters: { minCurrentTier: "PLATINUM", maxCurrentTier: "SILVER" },
			expected: true,
		},
		{
			why: "current tier in range",
			filters: { minCurrentTier: "SILVER", maxCurrentTier: "PLATINUM" },
			expected: true,
		},
		{
			why: "current tier under min",
			filters: { minCurrentTier: "PLATINUM" },
			expected: false,
		},
		{
			why: "peak tier only max bound",
			filters: { maxPeakTier: "LEVIATHAN" },
			expected: true,
		},
		{
			why: "peak tier above max",
			filters: { maxPeakTier: "PLATINUM" },
			expected: false,
		},
		{
			why: "missing stats never match",
			filters: {
				plusTier: 3,
				minDiv: "11",
				minPeakTier: "IRON",
				weapons: [10],
			},
			stats: NO_STATS,
			mode: "ANY",
			expected: false,
		},
		{
			why: "ALL with one failing",
			filters: { weapons: [10], plusTier: 1 },
			mode: "ALL",
			expected: false,
		},
		{
			why: "ANY with one passing",
			filters: { weapons: [10], plusTier: 1 },
			mode: "ANY",
			expected: true,
		},
	])("$why", ({ filters, stats = STATS, mode = "ALL", expected }) => {
		expect(
			TournamentLFGFilters.playerMatches(
				stats,
				{ ...NO_FILTERS, ...filters },
				mode,
			),
		).toBe(expected);
	});
});

describe("TournamentLFGFilters.sortedGroupsByMatches", () => {
	const MATCHING: TournamentLFGFilters.PlayerFilterStats = {
		...STATS,
		weaponIds: [10],
	};
	const filters: TournamentLFGFilters.Filters = {
		...NO_FILTERS,
		weapons: [10],
	};
	const group = (id: number, memberIds: number[]) => ({
		id,
		members: memberIds.map((memberId) => ({ id: memberId })),
	});
	const noteCard = (sentiment: "POSITIVE" | "NEUTRAL" | "NEGATIVE") =>
		({
			privateNote: { sentiment, text: "", updatedAt: 0 },
		}) as unknown as UserCardData;

	test("brackets groups by their count of matching members", () => {
		const result = TournamentLFGFilters.sortedGroupsByMatches({
			groups: [group(1, [10, 11]), group(2, [20, 21]), group(3, [30])],
			filterStats: { 10: MATCHING, 20: MATCHING, 21: MATCHING },
			filters,
			mode: "ALL",
			friendIds: [],
			userCards: {},
		});

		expect(ids(result)).toEqual({ 0: [3], 1: [1], 2: [2] });
	});

	test("sorts each bracket friends, positive, neutral then negative", () => {
		const result = TournamentLFGFilters.sortedGroupsByMatches({
			groups: [
				group(1, [10]),
				group(2, [20]),
				group(3, [30]),
				group(4, [40]),
				group(5, [50]),
			],
			filterStats: {},
			filters,
			mode: "ALL",
			friendIds: [40],
			userCards: {
				10: noteCard("NEGATIVE"),
				30: noteCard("POSITIVE"),
				40: noteCard("NEGATIVE"),
			},
		});

		expect(ids(result)).toEqual({ 0: [4, 3, 2, 5, 1] });
	});

	test("keeps a friend's group in its own bracket", () => {
		const result = TournamentLFGFilters.sortedGroupsByMatches({
			groups: [group(1, [10]), group(2, [20, 21])],
			filterStats: { 10: MATCHING, 20: MATCHING, 21: MATCHING },
			filters,
			mode: "ALL",
			friendIds: [10],
			userCards: {},
		});

		expect(
			TournamentLFGFilters.flattenByMatches(result).map((g) => g.id),
		).toEqual([2, 1]);
	});
});

describe("TournamentLFGFilters.flattenByMatches", () => {
	test("lists the brackets most matches first", () => {
		expect(
			TournamentLFGFilters.flattenByMatches({ 0: ["c"], 1: ["b"], 3: ["a"] }),
		).toEqual(["a", "b", "c"]);
	});
});

function ids(groupsByMatches: Record<number, Array<{ id: number }>>) {
	return Object.fromEntries(
		Object.entries(groupsByMatches).map(([key, groups]) => [
			key,
			groups.map((g) => g.id),
		]),
	);
}
