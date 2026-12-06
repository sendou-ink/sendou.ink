import * as v from "valibot";
import * as PersistedState from "~/modules/persisted-state/persisted-state";

/** The plan being edited in the planner as `PlanEncoding.encode` text, restored when the planner opens again. */
export const autosavedPlanPersisted = PersistedState.define({
	key: "map-planner-plan",
	storage: "local",
	schema: v.nullable(v.string()),
	default: null,
});
