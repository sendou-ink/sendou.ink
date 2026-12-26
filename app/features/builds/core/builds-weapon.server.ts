import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponIdToType } from "~/modules/in-game-lists/weapon-ids";
import { weaponNameSlugToId } from "~/utils/english-weapon-names";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";

export function buildsWeaponIdFromSlug(slug: unknown): MainWeaponId {
	const weaponId = notFoundIfNullish(
		typeof slug === "string" ? weaponNameSlugToId(slug) : null,
	);
	if (weaponIdToType(weaponId) === "ALT_SKIN") notFound();

	return weaponId;
}
