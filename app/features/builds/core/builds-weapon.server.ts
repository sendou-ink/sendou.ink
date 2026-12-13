import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponIdToType } from "~/modules/in-game-lists/weapon-ids";
import { weaponNameSlugToId } from "~/utils/english-weapon-names";
import { notFound, notFoundIfNullish } from "~/utils/remix.server";

/** The weapon of a weapon's builds pages (builds, stats, popular) by its slug. Throws a 404 for an unknown slug or an alt skin. */
export function buildsWeaponIdFromSlug(slug: unknown): MainWeaponId {
	const weaponId = notFoundIfNullish(
		typeof slug === "string" ? weaponNameSlugToId(slug) : null,
	);
	if (weaponIdToType(weaponId) === "ALT_SKIN") notFound();

	return weaponId;
}
