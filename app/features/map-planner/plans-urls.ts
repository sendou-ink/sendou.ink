import type { Plan } from "./core/PlanDocument";
import * as PlanEncoding from "./core/PlanEncoding";
import type { MapKey } from "./core/PlanMap";
import { PLAN_URL_PARAM_MAX_LENGTH } from "./plans-constants";
import { plansSearchParams } from "./plans-search-params";

// XXX: PLANNER_URL once the new planner replaces the tldraw one
const NEW_PLANNER_URL = "/plans/next";

/** Path of a link opening the plan, every tab of it, in the planner. `null` when the plan is too big for a link. */
export function planLinkPath(plan: Plan) {
	const param = PlanEncoding.toUrlParam(plan);
	if (param.length > PLAN_URL_PARAM_MAX_LENGTH) return null;

	return plansSearchParams.href(NEW_PLANNER_URL, { plan: param });
}

/** A map's cutout image. */
// XXX: serve the cutouts from the assets repo (`${STATIC_ASSETS_URL}/planner-cutouts/`) instead of public/, with a content hash in the file name so a new export isn't hidden by a cached one; upload them and delete public/planner-cutouts/ before the map planner epic is done
export function plannerCutoutUrl(key: MapKey) {
	return `/planner-cutouts/${key}.avif`;
}
