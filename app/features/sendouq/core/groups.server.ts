import { HALF_TIERS } from "~/features/mmr/mmr-constants";
import { halfTierIndex } from "~/features/mmr/mmr-utils";
import type { TieredSkill } from "~/features/mmr/tiered.server";
import { invariant } from "~/utils/invariant";
import type { TierDifference } from "../q-types";

const BEST_INDEX_WITHOUT_LEVIATHAN = halfTierIndex({
	name: "DIAMOND",
	isPlus: true,
});

export function tierDifferenceToRangeOrExact({
	ourTier,
	theirTier,
	isAccurateTiers,
}: {
	ourTier: TieredSkill["tier"];
	theirTier: TieredSkill["tier"];
	isAccurateTiers: boolean;
}): TierDifference {
	if (ourTier.name === theirTier.name && ourTier.isPlus === theirTier.isPlus) {
		return { type: "exact", diff: 0, tier: structuredClone(ourTier) };
	}

	const tier1Idx = getTierIndex(ourTier, isAccurateTiers);
	const tier2Idx = getTierIndex(theirTier, isAccurateTiers);
	invariant(tier1Idx !== null, "tier1 not found");
	invariant(tier2Idx !== null, "tier2 not found");

	const idxDiff = Math.abs(tier1Idx - tier2Idx);

	const lowerTierIdx = tier1Idx + idxDiff;
	const upperTierIdx = tier1Idx - idxDiff;

	if (
		lowerTierIdx >= HALF_TIERS.length ||
		upperTierIdx < bestTierIndex(isAccurateTiers)
	) {
		return { type: "exact", diff: idxDiff, tier: structuredClone(theirTier) };
	}

	return {
		type: "range",
		diff: [-idxDiff, idxDiff],
		range: [
			structuredClone(HALF_TIERS[lowerTierIdx]),
			structuredClone(HALF_TIERS[upperTierIdx]),
		],
	};
}

/** Position of the tier in the best-first {@link HALF_TIERS}, `null` without a tier or for Leviathan while tiers are not accurate. */
export function getTierIndex(
	tier: TieredSkill["tier"] | null | undefined,
	isAccurateTiers: boolean,
) {
	if (!tier) return null;

	const index = halfTierIndex(tier);

	return index < bestTierIndex(isAccurateTiers) ? null : index;
}

function bestTierIndex(isAccurateTiers: boolean) {
	return isAccurateTiers ? 0 : BEST_INDEX_WITHOUT_LEVIATHAN;
}
