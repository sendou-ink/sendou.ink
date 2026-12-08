import { type CacheEntry, cachified } from "@epic-web/cachified";
import { minutesToMilliseconds } from "date-fns";
import * as R from "remeda";
import type { Tables } from "~/db/tables";
import { cache, ttl } from "~/utils/cache.server";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "../leaderboards/leaderboards-constants";
import { USER_SKILLS_CACHE_KEY } from "../sendouq/q-constants";
import {
	TIERS,
	TIERS_BEFORE_LEVIATHAN,
	type TierName,
	USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN,
} from "./mmr-constants";
import { tierOfOrdinal } from "./mmr-utils";
import * as SkillRepository from "./SkillRepository.server";

export interface TieredSkill {
	ordinal: number;
	tier: {
		name: TierName;
		isPlus: boolean;
	};
	approximate: boolean;
}

/** Season's tiers and SP leaderboard placements, cached by {@link userSkills}. */
interface UserSkills {
	userSkills: Record<string, TieredSkill>;
	/** SP leaderboard placement of each user with enough sets to be ranked */
	leaderboardPlacements: Record<string, number>;
	intervals: SkillTierInterval[];
	isAccurateTiers: boolean;
	/** Latest skill of every user, best first, kept so {@link refreshUserSkillsOf} can update the rest without reading them all again */
	orderedPoints: SeasonPoint[];
	/** Users ranked last season, which shape the tiers until Leviathan unlocks; `null` once it has */
	rankedLastSeasonUserIds: Set<number> | null;
}

type SeasonPoint = Awaited<
	ReturnType<typeof SkillRepository.findOrderedUserOrdinalsBySeason>
>[number];

export async function freshUserSkills(season: number): Promise<UserSkills> {
	const orderedPoints =
		await SkillRepository.findOrderedUserOrdinalsBySeason(season);

	const rankedLastSeasonUserIds = isLeviathanUnlockedFor(orderedPoints)
		? null
		: await findRankedUserIds(season - 1);
	const { intervals, isAccurateTiers } = tierIntervals(
		orderedPoints,
		rankedLastSeasonUserIds,
	);

	return {
		intervals,
		isAccurateTiers,
		userSkills: Object.fromEntries(
			orderedPoints.map((point) => [
				point.userId,
				tieredSkill(point, intervals),
			]),
		),
		leaderboardPlacements: placementsByUserId(orderedPoints),
		orderedPoints,
		rankedLastSeasonUserIds,
	};
}

const userSkillsCacheKey = (season: number) =>
	`${USER_SKILLS_CACHE_KEY}-${season}`;

export function userSkills(season: number, { forceFresh = false } = {}) {
	return cachified({
		key: userSkillsCacheKey(season),
		cache,
		forceFresh,
		// no ttl once the season has skills: its tiers only go stale when a match
		// of it is played, and those code paths refresh this themselves
		getFreshValue: async (context) => {
			const value = await freshUserSkills(season);

			if (Object.keys(value.userSkills).length === 0) {
				context.metadata.ttl = ttl(minutesToMilliseconds(30));
			}

			return value;
		},
	});
}

/** User's skill of the season with their SP leaderboard placement, `null` until they have played enough sets to be ranked. */
export async function rankedUserSkill({
	season,
	userId,
}: {
	season: number;
	userId: number;
}) {
	const { userSkills: skills, leaderboardPlacements } =
		await userSkills(season);
	const skill = skills[userId];
	if (!skill || skill.approximate) return null;

	return { ...skill, leaderboardPlacement: leaderboardPlacements[userId] };
}

/** Rebuilds the season's cached tiers and leaderboard placements from every user's latest skill. */
export async function refreshUserSkills(season: number) {
	await userSkills(season, { forceFresh: true });
}

/**
 * Updates the season's cached tiers and leaderboard placements after the latest skill of `userIds` changed (the players of a finished SendouQ match).
 * Only their skills are read again, so it is much cheaper than {@link refreshUserSkills} but gives the same result. Falls back to it when the season is not cached.
 */
export async function refreshUserSkillsOf({
	season,
	userIds,
}: {
	season: number;
	userIds: number[];
}) {
	const changedPoints = await SkillRepository.findUserOrdinalsBySeason({
		season,
		userIds,
	});

	const cacheKey = userSkillsCacheKey(season);
	const cached = cache.get(cacheKey) as CacheEntry<UserSkills> | undefined;
	// a season cached with a ttl has no skills yet
	if (!cached || cached.metadata.ttl !== null) {
		return refreshUserSkills(season);
	}

	const updated = withChangedPoints(cached.value, { userIds, changedPoints });
	if (!updated) return refreshUserSkills(season);

	cache.set(cacheKey, { ...cached, value: updated });
}

export type SkillTierInterval = ReturnType<
	typeof skillTierIntervals
>["intervals"][number];

function isRanked(point: Pick<Tables["Skill"], "matchesCount">) {
	return point.matchesCount >= MATCHES_COUNT_NEEDED_FOR_LEADERBOARD;
}

function isLeviathanUnlockedFor(points: SeasonPoint[]) {
	let rankedCount = 0;
	for (const point of points) {
		if (isRanked(point)) rankedCount++;
	}

	return rankedCount >= USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN;
}

async function findRankedUserIds(season: number) {
	if (season < 0) return new Set<number>();

	return new Set(
		(await SkillRepository.findOrderedUserOrdinalsBySeason(season))
			.filter(isRanked)
			.map((point) => point.userId),
	);
}

function tierIntervals(
	orderedPoints: SeasonPoint[],
	rankedLastSeasonUserIds: Set<number> | null,
) {
	if (!rankedLastSeasonUserIds) {
		return skillTierIntervals(orderedPoints.filter(isRanked), {
			hasLeviathan: true,
		});
	}

	return skillTierIntervals(
		earlySeasonTierShapingPoints(orderedPoints, rankedLastSeasonUserIds),
		{ hasLeviathan: false },
	);
}

/** Before enough players are ranked, tiers come from those ranked last season so seeded skills map back to their own half tiers (players seeded from older seasons would push the cut-offs down). */
function earlySeasonTierShapingPoints(
	points: SeasonPoint[],
	rankedLastSeasonUserIds: Set<number>,
) {
	const returningPoints = points.filter((point) =>
		rankedLastSeasonUserIds.has(point.userId),
	);

	return returningPoints.length > 0 ? returningPoints : points;
}

function tieredSkill(
	point: SeasonPoint,
	intervals: SkillTierInterval[],
): TieredSkill {
	return {
		ordinal: point.ordinal,
		tier: tierOfOrdinal(intervals, point.ordinal),
		approximate: !isRanked(point),
	};
}

/** `null` when only a full rebuild can tell: Leviathan got locked again and last season's ranked users are not at hand. */
function withChangedPoints(
	previous: UserSkills,
	{
		userIds,
		changedPoints,
	}: { userIds: number[]; changedPoints: SeasonPoint[] },
): UserSkills | null {
	const changedUserIds = new Set(userIds);
	const orderedPoints = previous.orderedPoints.filter(
		(point) => !changedUserIds.has(point.userId),
	);
	for (const point of changedPoints) {
		orderedPoints.splice(insertionIndex(orderedPoints, point), 0, point);
	}

	const isLeviathanUnlocked = isLeviathanUnlockedFor(orderedPoints);
	if (!isLeviathanUnlocked && !previous.rankedLastSeasonUserIds) return null;
	const rankedLastSeasonUserIds = isLeviathanUnlocked
		? null
		: previous.rankedLastSeasonUserIds;

	const { intervals, isAccurateTiers } = tierIntervals(
		orderedPoints,
		rankedLastSeasonUserIds,
	);

	// updated in place, a copy of every user's entry costs as much as building them again
	const tieredSkills = previous.userSkills;
	for (const userId of userIds) {
		delete tieredSkills[userId];
	}
	const pointsToRetier = R.isDeepEqual(intervals, previous.intervals)
		? changedPoints
		: orderedPoints;
	for (const point of pointsToRetier) {
		const current = tieredSkills[point.userId];
		const tier = tierOfOrdinal(intervals, point.ordinal);
		if (
			current?.tier.name === tier.name &&
			current.tier.isPlus === tier.isPlus
		) {
			continue;
		}

		tieredSkills[point.userId] = tieredSkill(point, intervals);
	}

	return {
		intervals,
		isAccurateTiers,
		userSkills: tieredSkills,
		leaderboardPlacements: placementsByUserId(orderedPoints),
		orderedPoints,
		rankedLastSeasonUserIds,
	};
}

/** Where `point` goes in the best first `orderedPoints`, after any it ties with. */
function insertionIndex(orderedPoints: SeasonPoint[], point: SeasonPoint) {
	let low = 0;
	let high = orderedPoints.length;
	while (low < high) {
		const middle = (low + high) >>> 1;
		if (orderedPoints[middle].ordinal >= point.ordinal) {
			low = middle + 1;
		} else {
			high = middle;
		}
	}

	return low;
}

function skillTierIntervals(
	points: Array<Pick<Tables["Skill"], "ordinal">>,
	{ hasLeviathan }: { hasLeviathan: boolean },
) {
	const totalPlayers = points.length;

	const tiersToUse = hasLeviathan ? TIERS : TIERS_BEFORE_LEVIATHAN;

	const allTiers = tiersToUse.flatMap((tier) =>
		[true, false].map((isPlus) => ({
			...tier,
			isPlus,
			percentile: tier.percentile / 2,
		})),
	);
	const result: Array<{
		name: TierName;
		isPlus: boolean;
		/** inclusive */
		neededOrdinal?: number;
	}> = [
		{
			name: tiersToUse[0].name,
			isPlus: true,
		},
	];

	if (points.length === 1) {
		result[0].neededOrdinal = points[0].ordinal;
		return { intervals: result, isAccurateTiers: hasLeviathan };
	}

	let previousPercentiles = 0;
	for (let i = 0; i < points.length; i++) {
		const currentTier = allTiers[result.length - 1];
		const currentPercentile = ((i + 1) / totalPlayers) * 100;

		// "isPlus" is top 50% of that tier
		const accPercentile = previousPercentiles + currentTier.percentile;

		if (currentPercentile > accPercentile) {
			// with few enough players the very first one already exceeds the top
			// tier's share, and there is nobody below them to close the tier at
			const previousPoints = points[i - 1] ?? points[i];
			const thisTier = result[result.length - 1];
			thisTier.neededOrdinal = previousPoints.ordinal;

			const newTier = allTiers[result.length];
			result.push({
				name: newTier.name,
				isPlus: newTier.isPlus,
			});
			previousPercentiles = accPercentile;
		}
	}

	return { intervals: result, isAccurateTiers: hasLeviathan };
}

/** Tied ordinals share a placement, the next one skipping as many as tied ("1224") */
function placementsByUserId(orderedPoints: SeasonPoint[]) {
	const result: Record<string, number> = {};

	let rankedCount = 0;
	let placement = 0;
	let previousOrdinal: number | null = null;
	for (const point of orderedPoints) {
		if (point.matchesCount < MATCHES_COUNT_NEEDED_FOR_LEADERBOARD) continue;

		rankedCount++;
		if (point.ordinal !== previousOrdinal) placement = rankedCount;
		previousOrdinal = point.ordinal;

		result[point.userId] = placement;
	}

	return result;
}
