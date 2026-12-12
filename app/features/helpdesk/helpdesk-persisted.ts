import * as v from "valibot";
import * as PersistedState from "~/modules/persisted-state/persisted-state";

/** Tournament id -> whether the user ticked "I've read this" on its helpdesk's read-before-asking note. */
export const readBeforeAskingPersisted = PersistedState.defineMap({
	keyPrefix: "helpdesk__read-before-asking__",
	storage: "local",
	schema: v.boolean(),
	default: false,
});
