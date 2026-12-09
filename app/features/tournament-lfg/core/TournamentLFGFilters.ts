/**
 * Sorting of the tournament LFG page's groups and sub posts by the viewer's filters. Filters never hide an entry, they
 * only order: groups go to brackets by how many of their members match, and within a bracket groups with a friend come
 * first, then by the viewer's private notes on the members (positive, neutral, negative).
 */
import type { TierName } from "~/features/mmr/mmr-constants";
import { compareTwoTiers } from "~/features/mmr/mmr-utils";
import { LUTI_DIVS } from "~/features/scrims/scrims-constants";
import type { LutiDiv } from "~/features/scrims/scrims-types";
import type { UserCardsById } from "~/features/user-card/user-card-types";
import { privateNoteSentimentScore } from "~/features/user-card/user-card-utils";
import type { MainWeaponId } from "~/modules/in-game-lists/types";

/** What the filters are matched against, per player. */
export type PlayerFilterStats = {
	plusTier: number | null;
	div: LutiDiv | null;
	/** Tier of the current (or the latest finished) SendouQ season. */
	currentTier: TierName | null;
	/** Best tier over every SendouQ season. */
	peakTier: TierName | null;
	weaponIds: MainWeaponId[];
};

/** Filters of the page, `null` (or empty) meaning not set. A range filter is active when either of its bounds is set. */
export type Filters = {
	weapons: MainWeaponId[];
	/** Matches this plus tier or above. */
	plusTier: number | null;
	minDiv: LutiDiv | null;
	maxDiv: LutiDiv | null;
	minCurrentTier: TierName | null;
	maxCurrentTier: TierName | null;
	minPeakTier: TierName | null;
	maxPeakTier: TierName | null;
};

/** `ALL` = a player has to match every active filter, `ANY` = at least one. */
export type MatchMode = "ALL" | "ANY";

/**
 * Whether the player matches the active filters, `false` when none is active. A stat the player lacks never matches.
 * @internal
 */
export function playerMatches(
	stats: PlayerFilterStats | undefined,
	filters: Filters,
	mode: MatchMode,
): boolean {
	const results = activeFilterResults(stats, filters);
	if (results.length === 0) return false;

	return mode === "ALL" ? results.every(Boolean) : results.some(Boolean);
}

/**
 * Groups by their count of matching members (key), each bracket sorted friends first, then by private note sentiment.
 * Every group is in exactly one bracket; with no active filter they are all in bracket `0`.
 */
export function sortedGroupsByMatches<T extends { members: { id: number }[] }>({
	groups,
	filterStats,
	filters,
	mode,
	friendIds,
	userCards,
}: {
	groups: T[];
	filterStats: Partial<Record<number, PlayerFilterStats>>;
	filters: Filters;
	mode: MatchMode;
	friendIds: number[];
	userCards: UserCardsById;
}): Record<number, T[]> {
	const groupsByMatches: Record<number, T[]> = {};
	for (const group of groups) {
		const matchCount = group.members.filter((member) =>
			playerMatches(filterStats[member.id], filters, mode),
		).length;
		groupsByMatches[matchCount] ??= [];
		groupsByMatches[matchCount].push(group);
	}

	const friends = new Set(friendIds);
	const hasFriend = (group: T) =>
		group.members.some((member) => friends.has(member.id));

	const sorted: Record<number, T[]> = {};
	for (const [matchCount, bracket] of Object.entries(groupsByMatches)) {
		sorted[Number(matchCount)] = bracket.toSorted(
			(a, b) =>
				Number(hasFriend(b)) - Number(hasFriend(a)) ||
				privateNoteSentimentScore(b.members, userCards) -
					privateNoteSentimentScore(a.members, userCards),
		);
	}

	return sorted;
}

/** The brackets of {@link sortedGroupsByMatches} flattened, most matches first. */
export function flattenByMatches<T>(groupsByMatches: Record<number, T[]>): T[] {
	return Object.keys(groupsByMatches)
		.map(Number)
		.toSorted((a, b) => b - a)
		.flatMap((matchCount) => groupsByMatches[matchCount]);
}

/** Whether any filter is set. */
export function isAnyFilterActive(filters: Filters) {
	return activeFilterResults(undefined, filters).length > 0;
}

function activeFilterResults(
	stats: PlayerFilterStats | undefined,
	filters: Filters,
): boolean[] {
	const results: boolean[] = [];

	if (filters.weapons.length > 0) {
		results.push(
			Boolean(stats?.weaponIds.some((id) => filters.weapons.includes(id))),
		);
	}

	if (filters.plusTier !== null) {
		results.push(
			typeof stats?.plusTier === "number" && stats.plusTier <= filters.plusTier,
		);
	}

	if (filters.minDiv !== null || filters.maxDiv !== null) {
		results.push(
			isDivInRange(stats?.div ?? null, filters.minDiv, filters.maxDiv),
		);
	}

	if (filters.minCurrentTier !== null || filters.maxCurrentTier !== null) {
		results.push(
			isTierInRange(
				stats?.currentTier ?? null,
				filters.minCurrentTier,
				filters.maxCurrentTier,
			),
		);
	}

	if (filters.minPeakTier !== null || filters.maxPeakTier !== null) {
		results.push(
			isTierInRange(
				stats?.peakTier ?? null,
				filters.minPeakTier,
				filters.maxPeakTier,
			),
		);
	}

	return results;
}

// TIERS and LUTI_DIVS both list the best first, so a lower index is better
function isTierInRange(
	tier: TierName | null,
	min: TierName | null,
	max: TierName | null,
) {
	if (tier === null) return false;

	return (
		(min === null || compareTwoTiers(tier, min) <= 0) &&
		(max === null || compareTwoTiers(tier, max) >= 0)
	);
}

function isDivInRange(
	div: LutiDiv | null,
	min: LutiDiv | null,
	max: LutiDiv | null,
) {
	if (div === null) return false;

	const index = LUTI_DIVS.indexOf(div);
	return (
		(min === null || index <= LUTI_DIVS.indexOf(min)) &&
		(max === null || index >= LUTI_DIVS.indexOf(max))
	);
}
