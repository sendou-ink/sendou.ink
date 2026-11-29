/**
 * Starting ratings of a new SendouQ season. Players are put in one of the 14 half tier
 * buckets (Leviathan+ ... Iron) and start at the median mu of the players ranked in that
 * half tier in the season that just ended.
 *
 * A player's bucket comes from the latest season they played: their half tier if they were
 * ranked in it, otherwise the bucket whose value is nearest to their mu. Plus members can be
 * lifted by a better half tier from a few recent seasons they were ranked in.
 */

import * as R from "remeda";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import { TIERS, type TierName } from "../mmr-constants";

// from prod database:
// sqlite> select avg(sigma) from skill where matchesCount > 10 and matchesCount < 20;
// 6.63571559436444
// sqlite> select avg(sigma) from skill where matchesCount > 15 and matchesCount < 25;
// 6.4242759350389
const SEEDED_SIGMA = 6.5;

/** How many of the latest seasons a plus member's best half tier is looked for in, by plus tier. */
const PLUS_TIER_LOOKBACK_SEASONS: Record<number, number> = {
	1: 3,
	2: 3,
	3: 2,
};

const HALF_TIERS = TIERS.flatMap((tier) =>
	[true, false].map((isPlus) => ({ name: tier.name, isPlus })),
);

export interface SeasonPlayer {
	userId: number;
	/** Final mu of the season */
	mu: number;
	matchesCount: number;
	/** Half tier of the season, only meaningful when ranked */
	tier: { name: TierName; isPlus: boolean };
}

/**
 * Starting skills of season `nth`. `seasons` holds the players of every earlier season keyed by
 * its nth (a missing season has no players). Players who have not played a set in any of them
 * get none. Empty without anyone ranked in season `nth - 1`.
 */
export function initialSkills({
	nth,
	seasons,
	plusMembers,
}: {
	nth: number;
	seasons: Record<number, SeasonPlayer[]>;
	plusMembers: Array<{ userId: number; plusTier: number }>;
}): Array<{ userId: number; mu: number; sigma: number }> {
	const bucketValues = bucketValuesOf(seasons[nth - 1] ?? []);
	if (!bucketValues) return [];

	const playersBySeason = R.mapValues(seasons, (players) =>
		R.indexBy(players, (player) => player.userId),
	);
	const plusTierByUserId = new Map(
		plusMembers.map((member) => [member.userId, member.plusTier]),
	);

	const userIds = R.unique(
		Object.values(seasons).flatMap((players) =>
			players.map((player) => player.userId),
		),
	);

	return userIds.flatMap((userId) => {
		const lastPlayed = lastPlayedBucket({
			userId,
			nth,
			playersBySeason,
			bucketValues,
		});
		if (lastPlayed === null) return [];

		const plusTier = plusTierByUserId.get(userId);
		const plusLookback =
			plusTier === undefined
				? null
				: bestRankedBucket({
						userId,
						playersBySeason,
						seasonNths: R.range(
							nth - (PLUS_TIER_LOOKBACK_SEASONS[plusTier] ?? 0),
							nth,
						),
					});

		const bucket =
			plusLookback === null ? lastPlayed : Math.min(lastPlayed, plusLookback);

		return [{ userId, mu: bucketValues[bucket], sigma: SEEDED_SIGMA }];
	});
}

/** Median mu of each half tier's ranked players, empty ones taking the nearest non-empty one's. `null` when every bucket is empty. */
function bucketValuesOf(players: SeasonPlayer[]) {
	const medians = HALF_TIERS.map((_, bucket) => {
		const mus = players
			.filter(
				(player) => isRanked(player) && bucketOfTier(player.tier) === bucket,
			)
			.map((player) => player.mu);

		return R.median(mus) ?? null;
	});

	if (medians.every((value) => value === null)) return null;

	return medians.map((value, bucket) => {
		if (value !== null) return value;

		for (let distance = 1; ; distance++) {
			const better = medians[bucket - distance];
			if (typeof better === "number") return better;
			const worse = medians[bucket + distance];
			if (typeof worse === "number") return worse;
		}
	});
}

function lastPlayedBucket({
	userId,
	nth,
	playersBySeason,
	bucketValues,
}: {
	userId: number;
	nth: number;
	playersBySeason: Record<number, Record<number, SeasonPlayer>>;
	bucketValues: number[];
}) {
	for (let season = nth - 1; season >= 0; season--) {
		const player = playersBySeason[season]?.[userId];
		if (!player || player.matchesCount === 0) continue;

		if (isRanked(player)) return bucketOfTier(player.tier);

		return nearestBucket(bucketValues, player.mu);
	}

	return null;
}

function bestRankedBucket({
	userId,
	playersBySeason,
	seasonNths,
}: {
	userId: number;
	playersBySeason: Record<number, Record<number, SeasonPlayer>>;
	seasonNths: number[];
}) {
	const buckets = seasonNths.flatMap((season) => {
		const player = playersBySeason[season]?.[userId];
		return player && isRanked(player) ? [bucketOfTier(player.tier)] : [];
	});

	return buckets.length > 0 ? Math.min(...buckets) : null;
}

function nearestBucket(bucketValues: number[], mu: number) {
	return R.firstBy(
		bucketValues.map((value, bucket) => ({ bucket, value })),
		({ value }) => Math.abs(value - mu),
	)!.bucket;
}

/** Index in {@link HALF_TIERS}, lower is better. */
function bucketOfTier(tier: SeasonPlayer["tier"]) {
	return HALF_TIERS.findIndex(
		(halfTier) =>
			halfTier.name === tier.name && halfTier.isPlus === tier.isPlus,
	);
}

function isRanked(player: SeasonPlayer) {
	return player.matchesCount >= MATCHES_COUNT_NEEDED_FOR_LEADERBOARD;
}
