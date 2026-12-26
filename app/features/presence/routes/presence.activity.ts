import { requireUser } from "~/features/auth/core/user.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import * as PresenceEvents from "../core/PresenceEvents.server";
import * as PresenceStore from "../core/PresenceStore.server";

export const POST = defineHandler(async () => {
	const user = requireUser();

	PresenceEvents.publish(PresenceStore.recordActivity(user.id));

	return null;
});
