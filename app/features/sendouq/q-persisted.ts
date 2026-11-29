import * as v from "valibot";
import * as PersistedState from "~/modules/persisted-state/persisted-state";

/** Keys of the other activities (lobbies, scrims, tournament LFGs) listed when the looking page's box of them was closed. */
export const dismissedOtherActivitiesPersisted = PersistedState.define({
	key: "sqDismissedOtherActivities",
	storage: "local",
	schema: v.array(v.string()),
	default: [],
});
