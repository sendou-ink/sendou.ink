import { describe, expect, test } from "vitest";
import * as BuildRanking from "./BuildRanking";

describe("BuildRanking.sortValue", () => {
	test.each([
		{ why: "+1 top 500", plusTier: 1, isTop500: true, expected: 2 },
		{ why: "+1", plusTier: 1, isTop500: false, expected: 3 },
		{ why: "+3", plusTier: 3, isTop500: false, expected: 7 },
		{
			why: "no plus tier, top 500",
			plusTier: null,
			isTop500: true,
			expected: 8,
		},
		{ why: "no plus tier", plusTier: null, isTop500: false, expected: 9 },
	])("$why → $expected", ({ plusTier, isTop500, expected }) => {
		expect(
			BuildRanking.sortValue({ plusTier, isTop500, isPrivate: false }),
		).toBe(expected);
	});

	test("ranks a top 500 player below every author of a higher plus tier", () => {
		const plusOne = BuildRanking.sortValue({
			plusTier: 1,
			isTop500: false,
			isPrivate: false,
		});
		const plusTwoTop500 = BuildRanking.sortValue({
			plusTier: 2,
			isTop500: true,
			isPrivate: false,
		});

		expect(plusOne!).toBeLessThan(plusTwoTop500!);
	});

	test("is null for a private build", () => {
		expect(
			BuildRanking.sortValue({ plusTier: 1, isTop500: true, isPrivate: true }),
		).toBeNull();
	});
});

describe("BuildRanking.isTop500", () => {
	test.each([
		{ why: "top 500 sort value", sortValue: 4, expected: true },
		{ why: "other sort value", sortValue: 5, expected: false },
		{ why: "private build", sortValue: null, expected: false },
	])("$why → $expected", ({ sortValue, expected }) => {
		expect(BuildRanking.isTop500(sortValue)).toBe(expected);
	});

	test("reads back what sortValue encodes", () => {
		for (const isTop500 of [true, false]) {
			const sortValue = BuildRanking.sortValue({
				plusTier: 2,
				isTop500,
				isPrivate: false,
			});

			expect(BuildRanking.isTop500(sortValue)).toBe(isTop500);
		}
	});
});
