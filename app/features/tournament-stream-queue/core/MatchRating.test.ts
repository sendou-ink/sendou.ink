import { describe, expect, test } from "vitest";
import * as MatchRating from "./MatchRating";

describe("MatchRating.closeness", () => {
	test.each([
		{ why: "equal skill", ordinals: [10, 10], rating: 5 },
		{ why: "gap of 1", ordinals: [10, 11], rating: 5 },
		{ why: "gap of 3", ordinals: [10, 13], rating: 4 },
		{ why: "gap of 5", ordinals: [10, 15], rating: 3 },
		{ why: "gap of 8", ordinals: [10, 2], rating: 2 },
		{ why: "gap of 15", ordinals: [-5, 10], rating: 1 },
	] as const)("rates a $why $rating", ({ ordinals, rating }) => {
		expect(MatchRating.closeness([...ordinals])?.rating).toBe(rating);
	});

	test.each([
		{ gap: 1, winrate: 0.53 },
		{ gap: 3, winrate: 0.64 },
		{ gap: 5, winrate: 0.73 },
		{ gap: 7, winrate: 0.79 },
		{ gap: 9, winrate: 0.85 },
		{ gap: 11, winrate: 0.9 },
		{ gap: 15, winrate: 0.97 },
		{ gap: 21, winrate: 0.99 },
	])(
		"expects the favourite to win about $winrate of sets at a gap of $gap, as in real sets",
		({ gap, winrate }) => {
			const result = MatchRating.closeness([gap, 0]);

			expect(result?.favouriteWinrate).toBeCloseTo(winrate, 1);
		},
	);

	test.each([
		{ why: "first team higher", ordinals: [12, 4], favouriteIdx: 0 },
		{ why: "second team higher", ordinals: [4, 12], favouriteIdx: 1 },
		{ why: "equal skill", ordinals: [4, 4], favouriteIdx: 0 },
	] as const)("picks the favourite: $why", ({ ordinals, favouriteIdx }) => {
		expect(MatchRating.closeness([...ordinals])?.favouriteIdx).toBe(
			favouriteIdx,
		);
	});

	test("gives a coin flip with equal skill", () => {
		expect(MatchRating.closeness([3, 3])?.favouriteWinrate).toBe(0.5);
	});

	test.each([
		{ why: "first team", ordinals: [null, 10] },
		{ why: "second team", ordinals: [10, null] },
		{ why: "both teams", ordinals: [null, null] },
	] as const)("is null when the $why has no seeding skill", ({ ordinals }) => {
		expect(MatchRating.closeness([...ordinals])).toBeNull();
	});
});

describe("MatchRating.seedQuality", () => {
	test.each([
		{ why: "top two of 8", seeds: [1, 2], fieldSize: 8, rating: 5 },
		{ why: "top two of 200", seeds: [1, 2], fieldSize: 200, rating: 5 },
		{ why: "seeds 1 and 3 of 8", seeds: [1, 3], fieldSize: 8, rating: 4 },
		{ why: "seeds 2 and 3 of 8", seeds: [2, 3], fieldSize: 8, rating: 3 },
		{ why: "seeds 10 and 14 of 64", seeds: [10, 14], fieldSize: 64, rating: 3 },
		{ why: "seeds 20 and 30 of 64", seeds: [20, 30], fieldSize: 64, rating: 2 },
		{ why: "bottom two of 8", seeds: [7, 8], fieldSize: 8, rating: 1 },
		{
			why: "top seed vs the last of 16",
			seeds: [1, 16],
			fieldSize: 16,
			rating: 2,
		},
	] as const)("rates $why $rating", ({ seeds, fieldSize, rating }) => {
		expect(
			MatchRating.seedQuality([
				{ seed: seeds[0], fieldSize },
				{ seed: seeds[1], fieldSize },
			]),
		).toBe(rating);
	});

	test("counts each team's seed in its own field", () => {
		expect(
			MatchRating.seedQuality([
				{ seed: 1, fieldSize: 4 },
				{ seed: 2, fieldSize: 32 },
			]),
		).toBe(5);
	});
});
