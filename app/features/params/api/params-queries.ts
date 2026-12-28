import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import * as WeaponParamsData from "../core/WeaponParamsData.server";
import { WEAPON_PARAMS_CACHE_CONTROL } from "../weapon-params-constants";

/**
 * The parameters of the main, sub or special weapon of the slug and of those it is compared with, with their history
 * across the game's versions. A 404 when no weapon has the slug.
 */
export const weaponParams = query(async (slug: string) => {
	"use server";

	return respond(notFoundIfNullish(WeaponParamsData.findBySlug(slug)), {
		headers: { "Cache-Control": WEAPON_PARAMS_CACHE_CONTROL },
	});
}, "weaponParams");
