import * as v from "valibot";
import { MAX_TABS } from "~/features/map-planner/core/PlanDocument";
import { id, safeNullableStringSchema } from "~/utils/schema";
import { MAP_NOTE } from "./map-notes-constants";

const visibilitySchema = v.variant("type", [
	v.object({ type: v.literal("PRIVATE") }),
	v.object({ type: v.literal("PUBLIC") }),
	v.object({ type: v.literal("TEAM"), teamId: id }),
]);

/** A plan saved as the logged in user's note (see `MapNote`): its tabs and who sees it. */
export const saveMapNoteSchema = v.object({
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
});
