import * as v from "valibot";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { numericEnum } from "~/utils/schema";
import * as MapCutout from "./core/MapCutout";
import * as PlanCallouts from "./core/PlanCallouts";
import * as PlanMap from "./core/PlanMap";

const mapKeySchema = v.custom<PlanMap.MapKey>(
	(value) => typeof value === "string" && PlanMap.parseKey(value) !== null,
);

/** What the map tool (a development page) saves of a map: how it is cut out of its render. */
export const saveCutoutSchema = v.object({
	/** The maps cut out with the settings: the one shown, and its stage's other modes when asked for. */
	keys: v.pipe(v.array(mapKeySchema), v.minLength(1)),
	settings: v.required(MapCutout.STORED_SETTINGS_SCHEMA),
});

/** What the map tool saves of a stage: its callouts. */
export const saveCalloutsSchema = v.object({
	stageId: numericEnum(stageIds),
	callouts: PlanCallouts.CALLOUTS_SCHEMA,
});
