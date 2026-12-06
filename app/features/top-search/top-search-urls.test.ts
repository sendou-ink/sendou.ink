import { describe, expect, test } from "vitest";
import { topSearchSearchParams } from "./top-search-search-params";
import { topSearchPage } from "./top-search-urls";

const LEADERBOARD = {
	month: 3,
	year: 2024,
	mode: "SZ",
	region: "WEST",
} as const;

describe("topSearchPage", () => {
	test("links to the leaderboard index without arguments", () => {
		expect(topSearchPage()).toBe("/xsearch");
	});

	test("leaves the page out without a rank", () => {
		expect(topSearchPage(LEADERBOARD)).toBe("/xsearch?month=3&year=2024");
	});

	test.each([
		{ why: "first rank", rank: 1, page: 1 },
		{ why: "last rank of page 1", rank: 100, page: 1 },
		{ why: "first rank of page 2", rank: 101, page: 2 },
		{ why: "last rank", rank: 500, page: 5 },
	])("opens the page holding the $why", ({ rank, page }) => {
		const href = topSearchPage({ ...LEADERBOARD, rank });

		expect(
			topSearchSearchParams.parse(new URL(href, "https://sendou.ink")).page,
		).toBe(page);
	});
});
