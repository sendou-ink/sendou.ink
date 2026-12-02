/**
 * The order builds are listed in on a weapon's builds page, stored per weapon of a build as `BuildWeapon.sortValue`
 * so the list reads straight off an index. Authors in a higher plus server tier come first and within a tier the
 * ones who have reached the top 500 of X Rank with that weapon. A private build has no sort value, which keeps it
 * off the weapon pages.
 */

/** The tier a user outside every plus server ranks as, below plus tier 3. */
export const NO_PLUS_TIER = 4;

/**
 * `BuildWeapon.sortValue` of a weapon of a build, smaller ranking first: twice the author's plus tier, one less when
 * they are top 500 with the weapon (2 for a top 500 player of +1, 9 for an author outside the plus servers without
 * a top 500 placement). Null for a private build.
 */
export function sortValue({
	plusTier,
	isTop500: authorIsTop500,
	isPrivate,
}: {
	plusTier: number | null;
	isTop500: boolean;
	isPrivate: boolean;
}): number | null {
	if (isPrivate) return null;

	return (plusTier ?? NO_PLUS_TIER) * 2 + (authorIsTop500 ? 0 : 1);
}

/** Whether the author of the build is top 500 with the weapon, read from its {@link sortValue}. */
export function isTop500(value: number | null): boolean {
	return value !== null && value % 2 === 0;
}
