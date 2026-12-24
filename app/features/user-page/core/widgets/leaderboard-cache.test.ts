import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	cachedUserWeaponXPLeaderboardPositions,
	cachedUserXPLeaderboardRanks,
	clearXPLeaderboardCaches,
	topSQLeaderboardSeasons,
} from "./utils.server";

vi.mock("~/features/mmr/core/Seasons", () => ({
	allFinished: () => [3, 2, 1],
}));
vi.mock("~/features/mmr/tiered.server", () => ({
	userSkills: async (season: number) => ({
		leaderboardPlacements: SQ_PLACEMENTS[season],
	}),
}));
vi.mock("~/features/leaderboards/LeaderboardRepository.server", () => ({
	findAllXPLeaderboard: async () => xp.leaderboard,
	findWeaponXPLeaderboard: async (weaponSplId: number) =>
		weaponSplId === 40 ? xp.leaderboard : xp.leaderboard.slice(2),
}));
vi.mock("~/features/top-search/XRankPlacementRepository.server", () => ({
	findLatestId: async () => xp.latestPlacementId,
}));

const SQ_PLACEMENTS: Record<number, Record<string, number>> = {
	1: { 100: 5, 400: 10 },
	2: { 100: 100, 400: 101 },
	3: { 100: 1 },
};

// user 200 has two linked players, the first entry is their best one
const XP_LEADERBOARD = [
	{ id: null, placementRank: 1 },
	{ id: 200, placementRank: 2 },
	{ id: 300, placementRank: 2 },
	{ id: 200, placementRank: 4 },
];

const xp = vi.hoisted(() => ({
	leaderboard: [] as Array<{ id: number | null; placementRank: number }>,
	latestPlacementId: 1,
}));

describe("topSQLeaderboardSeasons", () => {
	test.each([
		{
			why: "leaves out seasons placed below the cutoff",
			userId: 100,
			maxPlacement: 10,
			seasons: [3, 1],
		},
		{
			why: "counts a placement right at the cutoff",
			userId: 100,
			maxPlacement: 100,
			seasons: [3, 2, 1],
		},
		{
			why: "skips seasons the user is not ranked in",
			userId: 400,
			maxPlacement: 100,
			seasons: [1],
		},
	])("$why", async ({ userId, maxPlacement, seasons }) => {
		expect(await topSQLeaderboardSeasons({ userId, maxPlacement })).toEqual({
			times: seasons.length,
			seasons,
		});
	});

	test("returns null for a user never placed high enough", async () => {
		expect(
			await topSQLeaderboardSeasons({ userId: 400, maxPlacement: 9 }),
		).toBeNull();
	});

	test("counts each season once when two widgets load concurrently", async () => {
		const [top10] = await Promise.all([
			topSQLeaderboardSeasons({ userId: 100, maxPlacement: 10 }),
			topSQLeaderboardSeasons({ userId: 100, maxPlacement: 100 }),
		]);

		expect(top10).toEqual({ times: 2, seasons: [3, 1] });
	});
});

describe("X Rank leaderboard widget caches", () => {
	beforeEach(() => {
		clearXPLeaderboardCaches();
		xp.leaderboard = XP_LEADERBOARD;
		xp.latestPlacementId = 1;
	});

	test("maps each user to the placement rank of their best entry", async () => {
		const ranks = await cachedUserXPLeaderboardRanks();

		expect([...ranks]).toEqual([
			[200, 2],
			[300, 2],
		]);
	});

	test("maps each user to the 1-based position of their best weapon entry", async () => {
		const positions = await cachedUserWeaponXPLeaderboardPositions(40);

		expect([...positions]).toEqual([
			[200, 2],
			[300, 3],
		]);
	});

	test("keeps a separate map per weapon", async () => {
		await cachedUserWeaponXPLeaderboardPositions(40);
		const otherWeaponPositions =
			await cachedUserWeaponXPLeaderboardPositions(50);

		expect([...otherWeaponPositions]).toEqual([
			[300, 1],
			[200, 2],
		]);
	});

	test("keeps serving the cached map while placements are unchanged", async () => {
		await cachedUserXPLeaderboardRanks();
		xp.leaderboard = [];

		expect((await cachedUserXPLeaderboardRanks()).size).toBe(2);
	});

	test("rebuilds the maps after new placements are imported", async () => {
		await cachedUserXPLeaderboardRanks();
		xp.leaderboard = [{ id: 300, placementRank: 1 }];
		xp.latestPlacementId = 2;

		expect([...(await cachedUserXPLeaderboardRanks())]).toEqual([[300, 1]]);
	});

	test("rebuilds the maps after they are cleared", async () => {
		await cachedUserXPLeaderboardRanks();
		xp.leaderboard = [{ id: 300, placementRank: 1 }];
		clearXPLeaderboardCaches();

		expect([...(await cachedUserXPLeaderboardRanks())]).toEqual([[300, 1]]);
	});
});
