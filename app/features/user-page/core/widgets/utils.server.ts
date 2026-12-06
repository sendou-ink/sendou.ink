import { cachified } from "@epic-web/cachified";
import { hoursToMilliseconds } from "date-fns";
import { ServerConfig } from "~/config.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { cache, ttl } from "~/utils/cache.server";

type LeaderboardTopData = {
	times: number;
	seasons: number[];
};

type UserSQLeaderboardTopData = Map<
	number,
	{
		TOP_10: LeaderboardTopData;
		TOP_100: LeaderboardTopData;
	}
>;

const SQ_LEADERBOARD_TOP_CACHE_KEY = "sq-leaderboard-top";

const xpLeaderboardMaps = new Map<string, Promise<Map<number, number>>>();
let xpLeaderboardMapsLatestPlacementId: number | null = null;

/** Per user: seasons placed in the SendouQ leaderboard top 10 and top 100. */
export function cachedUserSQLeaderboardTopData() {
	return cachified({
		key: SQ_LEADERBOARD_TOP_CACHE_KEY,
		cache,
		ttl: ttl(hoursToMilliseconds(2)),
		staleWhileRevalidate: ttl(hoursToMilliseconds(48)),
		getFreshValue: userSQLeaderboardTopData,
	});
}

/** Per user: their placement rank in the X Rank leaderboard of all weapons. */
export function cachedUserXPLeaderboardRanks() {
	return cachedXPLeaderboardMap("ALL", async () =>
		firstValuePerUser(
			await LeaderboardRepository.findAllXPLeaderboard(),
			(entry) => entry.placementRank,
		),
	);
}

/** Per user: their 1-based position in the X Rank leaderboard of one weapon. */
export function cachedUserWeaponXPLeaderboardPositions(
	weaponSplId: MainWeaponId,
) {
	return cachedXPLeaderboardMap(`WEAPON-${weaponSplId}`, async () =>
		firstValuePerUser(
			await LeaderboardRepository.findWeaponXPLeaderboard(weaponSplId),
			(_entry, index) => index + 1,
		),
	);
}

/**
 * Empties the X Rank leaderboard maps. Call after a player is linked to or unlinked from a user.
 * A placement import needs no call, it is noticed from the newest placement id.
 */
export function clearXPLeaderboardCaches() {
	xpLeaderboardMaps.clear();
}

async function userSQLeaderboardTopData(): Promise<UserSQLeaderboardTopData> {
	const result: UserSQLeaderboardTopData = new Map();

	for (const season of Seasons.allFinished()) {
		const leaderboard =
			await LeaderboardRepository.findUserSPLeaderboard(season);

		for (const entry of leaderboard) {
			const userId = entry.id;
			const placementRank = entry.placementRank;

			if (!result.has(userId)) {
				result.set(userId, {
					TOP_10: { times: 0, seasons: [] },
					TOP_100: { times: 0, seasons: [] },
				});
			}

			const userData = result.get(userId)!;

			if (placementRank <= 10) {
				userData.TOP_10.times += 1;
				userData.TOP_10.seasons.push(season);
			}

			if (placementRank <= 100) {
				userData.TOP_100.times += 1;
				userData.TOP_100.seasons.push(season);
			}
		}
	}

	return result;
}

function firstValuePerUser<T extends { id: number | null }>(
	entries: T[],
	value: (entry: T, index: number) => number,
) {
	const result = new Map<number, number>();

	for (const [index, entry] of entries.entries()) {
		if (entry.id === null || result.has(entry.id)) continue;

		result.set(entry.id, value(entry, index));
	}

	return result;
}

async function cachedXPLeaderboardMap(
	key: string,
	getFreshValue: () => Promise<Map<number, number>>,
) {
	if (ServerConfig.disableCache) return getFreshValue();

	const latestPlacementId = await XRankPlacementRepository.findLatestId();
	if (latestPlacementId !== xpLeaderboardMapsLatestPlacementId) {
		xpLeaderboardMaps.clear();
		xpLeaderboardMapsLatestPlacementId = latestPlacementId;
	}

	const cached = xpLeaderboardMaps.get(key);
	if (cached) return cached;

	const fresh = getFreshValue();
	xpLeaderboardMaps.set(key, fresh);
	fresh.catch(() => {
		if (xpLeaderboardMaps.get(key) === fresh) xpLeaderboardMaps.delete(key);
	});

	return fresh;
}
