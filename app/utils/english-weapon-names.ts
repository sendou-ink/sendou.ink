import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import englishWeaponNames from "../../locales/en/weapons.json";
import { mySlugify } from "./urls";

/** English name of the weapon, regardless of the language in-game names are shown in */
export function englishWeaponName(weapon: AnyWeapon): string {
	const key = `${weapon.type}_${weapon.id}`;

	return englishWeaponNames[key as keyof typeof englishWeaponNames];
}

/** URL slug of the weapon, always derived from its English name */
export function weaponSlug(weapon: AnyWeapon): string {
	return mySlugify(englishWeaponName(weapon));
}

let slugToMainWeaponId: Map<string, MainWeaponId> | undefined;

/** The main weapon (alt skins included) whose {@link weaponSlug} `slug` is, case ignored, `null` for none. */
export function weaponNameSlugToId(slug?: string): MainWeaponId | null {
	if (!slug) return null;

	slugToMainWeaponId ??= new Map(
		Object.entries(englishWeaponNames)
			.filter(([key]) => key.startsWith("MAIN_"))
			.map(([key, name]) => [
				mySlugify(name),
				Number(key.replace("MAIN_", "")) as MainWeaponId,
			]),
	);

	return slugToMainWeaponId.get(slug.toLowerCase()) ?? null;
}
