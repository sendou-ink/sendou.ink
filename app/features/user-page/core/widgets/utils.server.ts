import { ServerConfig } from "~/config.server";
import * as LeaderboardRepository from "~/features/leaderboards/LeaderboardRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userSkills } from "~/features/mmr/tiered.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";

const xpLeaderboardMaps = new Map<string, Promise<Map<number, number>>>();
let xpLeaderboardMapsLatestPlacementId: number | null = null;

/** Finished seasons the user placed `maxPlacement` or better in on the SendouQ leaderboard, newest first. `null` without any. */
export async function topSQLeaderboardSeasons({
	userId,
	maxPlacement,
}: {
	userId: number;
	maxPlacement: number;
}) {
	const seasons: number[] = [];
	for (const season of Seasons.allFinished()) {
		const placement = (await userSkills(season)).leaderboardPlacements[userId];
		if (typeof placement === "number" && placement <= maxPlacement) {
			seasons.push(season);
		}
	}

	return seasons.length > 0 ? { times: seasons.length, seasons } : null;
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
