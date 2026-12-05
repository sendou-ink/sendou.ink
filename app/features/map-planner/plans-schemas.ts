import * as v from "valibot";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import { _action, numericEnum } from "~/utils/schema";
import * as MapCutout from "./core/MapCutout";
import * as PlanCallouts from "./core/PlanCallouts";
import * as PlanMap from "./core/PlanMap";

const mapKeySchema = v.custom<PlanMap.MapKey>(
	(value) => typeof value === "string" && PlanMap.parseKey(value) !== null,
);

/** What the map tool (a development page) saves into the checkout. */
export const mapToolActionSchema = v.variant("_action", [
	v.object({
		_action: _action("SAVE_CUTOUT"),
		/** The maps cut out with the settings: the one shown, and its stage's other modes when asked for. */
		keys: v.pipe(v.array(mapKeySchema), v.minLength(1)),
		settings: v.required(MapCutout.STORED_SETTINGS_SCHEMA),
	}),
	v.object({
		_action: _action("SAVE_CALLOUTS"),
		stageId: numericEnum(stageIds),
		callouts: PlanCallouts.CALLOUTS_SCHEMA,
	}),
]);
