import { beforeEach, describe, expect, test, vi } from "vitest";
import {
	cachedUserSQLeaderboardTopData,
	cachedUserWeaponXPLeaderboardPositions,
	cachedUserXPLeaderboardRanks,
	clearXPLeaderboardCaches,
} from "./utils.server";

// One finished season, one user sitting at rank 5 (so: top-10 AND top-100).
vi.mock("~/features/mmr/core/Seasons", () => ({
	allFinished: () => [1],
}));
vi.mock("~/features/leaderboards/LeaderboardRepository.server", () => ({
	findUserSPLeaderboard: async () => [{ id: 100, placementRank: 5 }],
	findAllXPLeaderboard: async () => xp.leaderboard,
	findWeaponXPLeaderboard: async (weaponSplId: number) =>
		weaponSplId === 40 ? xp.leaderboard : xp.leaderboard.slice(2),
}));
vi.mock("~/features/top-search/XRankPlacementRepository.server", () => ({
	findLatestId: async () => xp.latestPlacementId,
}));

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

describe("SendouQ leaderboard widget cache", () => {
	test("counts a season once when the cache is filled concurrently", async () => {
		// mirrors UserRepository.findWidgetsByUserId: two widgets hit a cold cache concurrently
		const [cache] = await Promise.all([
			cachedUserSQLeaderboardTopData(),
			cachedUserSQLeaderboardTopData(),
		]);

		const user = cache.get(100)!;

		expect(user.TOP_10.times).toBe(1);
		expect(user.TOP_10.seasons).toEqual([1]);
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
