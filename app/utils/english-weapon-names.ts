import type { AnyWeapon } from "~/features/build-analyzer/analyzer-types";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import englishWeaponNames from "../../locales/en/weapons.json";

/** English name of the weapon, regardless of the language in-game names are shown in */
export function englishWeaponName(weapon: AnyWeapon): string {
	const key = `${weapon.type}_${weapon.id}`;

	return englishWeaponNames[key as keyof typeof englishWeaponNames];
}

export function weaponSlug(weapon: AnyWeapon): string {
	return slugOfName(englishWeaponName(weapon));
}

let slugToMainWeaponId: Map<string, MainWeaponId> | undefined;

/** The main weapon (alt skins included) whose {@link weaponSlug} `slug` is, case ignored, `null` for none. */
export function weaponNameSlugToId(slug?: string): MainWeaponId | null {
	if (!slug) return null;

	slugToMainWeaponId ??= new Map(
		Object.entries(englishWeaponNames)
			.filter(([key]) => key.startsWith("MAIN_"))
			.map(([key, name]) => [
				slugOfName(name),
				Number(key.replace("MAIN_", "")) as MainWeaponId,
			]),
	);

	return slugToMainWeaponId.get(slug.toLowerCase()) ?? null;
}

// same as `mySlugify` for these names, whose library every page would load for the search
function slugOfName(name: string) {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, "")
		.replace(/[\s-]+/g, "-");
}
