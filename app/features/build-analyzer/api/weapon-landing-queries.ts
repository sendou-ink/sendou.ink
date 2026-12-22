import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { WEAPON_KITS_CACHE_CONTROL } from "../analyzer-constants";
import {
	landingWeapons,
	viewerWeaponPoolIds,
} from "../core/weapon-landing.server";

/** Every weapon `<WeaponLanding />` lists (alt skins excluded) with its kit. */
export const weaponsWithKit = query(async () => {
	"use server";

	return respond(landingWeapons(), {
		headers: { "Cache-Control": WEAPON_KITS_CACHE_CONTROL },
	});
}, "weaponsWithKit");

/** The logged in viewer's weapon pool as canonical weapon ids, empty when logged out. */
export const viewerWeaponPoolSplIds = query(async () => {
	"use server";

	return viewerWeaponPoolIds();
}, "viewerWeaponPoolSplIds");
