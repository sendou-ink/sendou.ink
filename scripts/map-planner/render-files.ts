// The MINI renders the map scripts read, from the assets repo's `planner-maps`
// folder.

import * as PlanMap from "../../app/features/map-planner/core/PlanMap";

/** File name of the map's MINI render in the assets repo's `planner-maps` folder. */
export function renderFileName(key: PlanMap.MapKey) {
	const { stageId, mode, variant } = PlanMap.parseKey(key)!;

	// only Mahi-Mahi Resort's low tide has a render of its own, no other variant has any
	const suffix = variant === "lowTide" ? "-DOWN" : variant ? `-${variant}` : "";
	return `${stageId}-${mode}-MINI${suffix}.png`;
}
