import * as v from "valibot";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { modeShort, numericEnum } from "~/utils/schema";
import * as PlanMap from "./core/PlanMap";
import { PLAN_URL_PARAM_MAX_LENGTH } from "./plans-constants";

/** What a link opens the planner with, read once when it opens and then removed from the URL. */
export const plansSearchParams = SearchParams.define({
	/** A whole plan, `PlanEncoding.toUrlParam` */
	plan: SP.param(
		v.nullable(v.pipe(v.string(), v.maxLength(PLAN_URL_PARAM_MAX_LENGTH))),
		{ loader: false },
	),
	/** With `mode`, an empty plan on that map */
	stage: SP.param(v.nullable(numericEnum(stageIds)), { loader: false }),
	mode: SP.param(v.nullable(modeShort), { loader: false }),
});

/** What the map tool (a development page) shows. */
export const mapToolSearchParams = SearchParams.define({
	map: SP.param(v.picklist(PlanMap.allKeys()), {
		default: "0-SZ",
		loader: false,
	}),
	layer: SP.param(v.picklist(["cutout", "callouts"]), {
		default: "cutout",
		loader: false,
	}),
});
