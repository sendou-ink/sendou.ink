import * as v from "valibot";
import { MAX_TABS } from "~/features/map-planner/core/PlanDocument";
import { _action, id, safeNullableStringSchema } from "~/utils/schema";
import { MAP_NOTE } from "./map-notes-constants";

const visibilitySchema = v.variant("type", [
	v.object({ type: v.literal("PRIVATE") }),
	v.object({ type: v.literal("PUBLIC") }),
	v.object({ type: v.literal("TEAM"), teamId: id }),
]);

/** What can be done to the logged in user's notes: save a plan as one (see `MapNote`) or delete one. */
export const mapNotesActionSchema = v.variant("_action", [
	v.object({
		_action: _action("SAVE_NOTE"),
		visibility: visibilitySchema,
		tabs: v.pipe(
			v.array(
				v.object({
					plan: v.pipe(v.string(), v.maxLength(MAP_NOTE.PLAN_MAX_LENGTH)),
					text: safeNullableStringSchema({ max: MAP_NOTE.TEXT_MAX_LENGTH }),
				}),
			),
			v.minLength(1),
			v.maxLength(MAX_TABS),
		),
	}),
	v.object({
		_action: _action("DELETE_NOTE"),
		noteId: id,
	}),
]);
