import { describe, expect, test } from "vitest";
import * as TeamShowcase from "./TeamShowcase";

describe("TeamShowcase.available", () => {
	test.each([
		{
			why: "everything",
			hasTeamMapPools: true,
			hasSeries: true,
			expected: ["mapPool", "seriesResults", "highlightedResults"],
		},
		{
			why: "no team map pools",
			hasTeamMapPools: false,
			hasSeries: true,
			expected: ["seriesResults", "highlightedResults"],
		},
		{
			why: "no series",
			hasTeamMapPools: true,
			hasSeries: false,
			expected: ["mapPool", "highlightedResults"],
		},
		{
			why: "highlights only",
			hasTeamMapPools: false,
			hasSeries: false,
			expected: ["highlightedResults"],
		},
	])("$why", ({ hasTeamMapPools, hasSeries, expected }) => {
		expect(TeamShowcase.available({ hasTeamMapPools, hasSeries })).toEqual(
			expected,
		);
	});
});

describe("TeamShowcase.resolve", () => {
	test("keeps the picked one when available", () => {
		expect(
			TeamShowcase.resolve({
				picked: "highlightedResults",
				availableTypes: ["mapPool", "seriesResults", "highlightedResults"],
			}),
		).toBe("highlightedResults");
	});

	test("falls back to the first available one", () => {
		expect(
			TeamShowcase.resolve({
				picked: "mapPool",
				availableTypes: ["seriesResults", "highlightedResults"],
			}),
		).toBe("seriesResults");
	});
});

describe("TeamShowcase.bestResults", () => {
	const NOW = Temporal.Instant.from("2026-11-01T00:00:00Z").epochMilliseconds;
	const daysAgo = (days: number) => NOW - days * 24 * 60 * 60 * 1000;

	/** One row per member on the result. */
	const result = ({
		userIds,
		teamKey,
		days,
		tier = null,
	}: {
		userIds: number[];
		teamKey: string;
		days: number;
		tier?: number | null;
	}): TeamShowcase.MemberResult[] =>
		userIds.map((userId) => ({
			userId,
			teamKey,
			eventName: `Event ${teamKey}`,
			logoUrl: null,
			startTime: daysAgo(days),
			placement: 1,
			participantCount: 16,
			tier,
		}));

	const shown = ({
		results,
		userIds = [1, 2, 3, 4],
		weighsTier = false,
	}: {
		results: TeamShowcase.MemberResult[][];
		userIds?: number[];
		weighsTier?: boolean;
	}) =>
		TeamShowcase.bestResults({
			results: results.flat(),
			userIds,
			now: NOW,
			weighsTier,
		}).map((r) => ({ event: r.eventName, userIds: r.userIds }));

	test("prefers a result more of the roster got together to newer ones of single members", () => {
		expect(
			shown({
				results: [
					result({ userIds: [1, 2], teamKey: "together", days: 20 }),
					result({ userIds: [1], teamKey: "solo-1", days: 10 }),
					result({ userIds: [2], teamKey: "solo-2", days: 5 }),
				],
			}),
		).toEqual([{ event: "Event together", userIds: [1, 2] }]);
	});

	test("prefers newer results to a shared one old enough", () => {
		expect(
			shown({
				results: [
					result({ userIds: [1, 2], teamKey: "together", days: 60 }),
					result({ userIds: [1], teamKey: "solo-1", days: 10 }),
					result({ userIds: [2], teamKey: "solo-2", days: 20 }),
				],
			}),
		).toEqual([
			{ event: "Event solo-1", userIds: [1] },
			{ event: "Event solo-2", userIds: [2] },
		]);
	});

	test("prefers the newer of two results with as many of the roster", () => {
		expect(
			shown({
				results: [
					result({ userIds: [1], teamKey: "old", days: 40 }),
					result({ userIds: [1], teamKey: "new", days: 30 }),
				],
			}),
		).toEqual([{ event: "Event new", userIds: [1] }]);
	});

	test.each([
		{ why: "tier weighed", weighsTier: true, expected: "Event x-tier" },
		{ why: "tier not weighed", weighsTier: false, expected: "Event untiered" },
	])(
		"prefers an older X tier result to a newer untiered one: $why",
		({ weighsTier, expected }) => {
			expect(
				shown({
					weighsTier,
					results: [
						result({ userIds: [1], teamKey: "x-tier", days: 20, tier: 1 }),
						result({ userIds: [1], teamKey: "untiered", days: 10 }),
					],
				}).map((r) => r.event),
			).toEqual([expected]);
		},
	);

	test("shows every member once, the newest result on top", () => {
		expect(
			shown({
				results: [
					result({ userIds: [1, 2], teamKey: "together", days: 15 }),
					result({ userIds: [1, 2], teamKey: "together-older", days: 25 }),
					result({ userIds: [3], teamKey: "solo-3", days: 10 }),
					result({ userIds: [4], teamKey: "solo-4", days: 20 }),
				],
			}),
		).toEqual([
			{ event: "Event solo-3", userIds: [3] },
			{ event: "Event together", userIds: [1, 2] },
			{ event: "Event solo-4", userIds: [4] },
		]);
	});

	test("lists the members of a result in the roster's order, leaving out results of non-members", () => {
		expect(
			shown({
				userIds: [3, 1],
				results: [
					result({ userIds: [1, 3], teamKey: "together", days: 10 }),
					result({ userIds: [9], teamKey: "stranger", days: 1 }),
				],
			}),
		).toEqual([{ event: "Event together", userIds: [3, 1] }]);
	});

	test("shows at most four results", () => {
		expect(
			shown({
				userIds: [1, 2, 3, 4, 5],
				results: [1, 2, 3, 4, 5].map((userId) =>
					result({ userIds: [userId], teamKey: String(userId), days: userId }),
				),
			}).map((r) => r.userIds),
		).toEqual([[1], [2], [3], [4]]);
	});
});
