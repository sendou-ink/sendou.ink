import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import { notFoundIfNullish } from "~/utils/remix.server";
import * as WeaponParamsData from "../core/WeaponParamsData.server";
import { WEAPON_PARAMS_CACHE_CONTROL } from "../weapon-params-constants";

// XXX: the cached answers outlive a deploy: the URL of a call is only its function id and arguments, so after a deploy a browser feeds an older build's answer (possibly of another shape) to the new code until it expires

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
