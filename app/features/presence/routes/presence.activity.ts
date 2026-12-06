import { requireUser } from "~/features/auth/core/user.server";
import { defineAction } from "~/form/define-action.server";
import * as PresenceStore from "../core/PresenceStore.server";

export const action = defineAction(async () => {
	const user = requireUser();

	PresenceStore.recordActivity(user.id);

	return null;
});
