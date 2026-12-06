import { Config } from "~/config";
import { PLANNER_URL } from "~/utils/urls";
import type { Plan } from "./core/PlanDocument";
import * as PlanEncoding from "./core/PlanEncoding";
import type { MapKey } from "./core/PlanMap";
import { PLAN_URL_PARAM_MAX_LENGTH } from "./plans-constants";
import { plansSearchParams } from "./plans-search-params";

const PLANNER_IMAGES_URL = `${Config.staticAssetsUrl}/planner`;

/** Path of a link opening the plan, every tab of it, in the planner. `null` when the plan is too big for a link. */
export function planLinkPath(plan: Plan) {
	const param = PlanEncoding.toUrlParam(plan);
	if (param.length > PLAN_URL_PARAM_MAX_LENGTH) return null;

	return plansSearchParams.href(PLANNER_URL, { plan: param });
}

/** A map's cutout image. */
export function plannerCutoutUrl(key: MapKey) {
	return plannerImageUrl(`cutouts/${key}.avif`);
}

/** The image of what ink can colour on a map: opaque there, see-through on floor ink doesn't stick to. */
export function plannerInkMaskUrl(key: MapKey) {
	return plannerImageUrl(`ink-masks/${key}.webp`);
}

/** The hatching of a map's Splat Zone, white on see-through, the zone being its index in the map's data. */
export function plannerZoneHatchingUrl(key: MapKey, zone: number) {
	return plannerImageUrl(`zones/${key}-${zone}.webp`);
}

/** A Rainmaker map's count image, see `MapRainmaker`. */
export function plannerRainmakerCountsUrl(key: MapKey) {
	return plannerImageUrl(`rainmaker-counts/${key}.webp`);
}

/** The Rainmaker weapon's picture. */
export function plannerRainmakerUrl() {
	return plannerImageUrl("rainmaker.avif");
}

/** One of the planner's images on the CDN by its path under the planner's folder, see `writePlannerImage`. */
function plannerImageUrl(name: string) {
	return `${PLANNER_IMAGES_URL}/${name}`;
}
