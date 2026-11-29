import { cachified } from "@epic-web/cachified";
import { minutesToMilliseconds } from "date-fns";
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

export async function freshUserSkills(season: number): Promise<{
	userSkills: Record<string, TieredSkill>;
	/** SP leaderboard placement of each user with enough sets to be ranked */
	leaderboardPlacements: Record<string, number>;
	intervals: SkillTierInterval[];
	isAccurateTiers: boolean;
}> {
	const points = await SkillRepository.findOrderedUserOrdinalsBySeason(season);

	const rankedPoints = points.filter(isRanked);
	const hasLeviathan =
		rankedPoints.length >= USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN;
	const { intervals, isAccurateTiers } = skillTierIntervals(
		hasLeviathan
			? rankedPoints
			: await earlySeasonTierShapingPoints(season, points),
		{ hasLeviathan },
	);

	return {
		intervals,
		isAccurateTiers,
		userSkills: Object.fromEntries(
			points.map((p) => {
				return [
					p.userId as number,
					{
						ordinal: p.ordinal,
						tier: tierOfOrdinal(intervals, p.ordinal),
						approximate: !isRanked(p),
					},
				];
			}),
		),
		leaderboardPlacements: placementsByUserId(points),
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

export async function refreshUserSkills(season: number) {
	await userSkills(season, { forceFresh: true });
}

export type SkillTierInterval = ReturnType<
	typeof skillTierIntervals
>["intervals"][number];

function isRanked(point: Pick<Tables["Skill"], "matchesCount">) {
	return point.matchesCount >= MATCHES_COUNT_NEEDED_FOR_LEADERBOARD;
}

/** Before enough players are ranked, tiers come from those ranked last season so seeded skills map back to their own half tiers (players seeded from older seasons would push the cut-offs down). */
async function earlySeasonTierShapingPoints<
	T extends Pick<Tables["Skill"], "userId">,
>(season: number, points: T[]) {
	if (season === 0) return points;

	const rankedLastSeasonUserIds = new Set(
		(await SkillRepository.findOrderedUserOrdinalsBySeason(season - 1))
			.filter(isRanked)
			.map((point) => point.userId),
	);
	const returningPoints = points.filter((point) =>
		rankedLastSeasonUserIds.has(point.userId),
	);

	return returningPoints.length > 0 ? returningPoints : points;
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
function placementsByUserId(
	orderedPoints: Array<
		Pick<Tables["Skill"], "ordinal" | "matchesCount" | "userId">
	>,
) {
	const result: Record<string, number> = {};

	let rankedCount = 0;
	let placement = 0;
	let previousOrdinal: number | null = null;
	for (const point of orderedPoints) {
		if (point.matchesCount < MATCHES_COUNT_NEEDED_FOR_LEADERBOARD) continue;

		rankedCount++;
		if (point.ordinal !== previousOrdinal) placement = rankedCount;
		previousOrdinal = point.ordinal;

		result[point.userId as number] = placement;
	}

	return result;
}
