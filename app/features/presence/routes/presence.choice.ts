import { requireUser } from "~/features/auth/core/user.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import * as PresenceEvents from "../core/PresenceEvents.server";
import * as PresenceStore from "../core/PresenceStore.server";
import { presenceChoiceSchema } from "../presence-schemas";

export const POST = defineHandler(
	{ body: presenceChoiceSchema },
	async ({ body }) => {
		const user = requireUser();

		await UserRepository.updateOwnPresenceChoice(body.choice);
		PresenceEvents.publish(PresenceStore.setChoice(user.id, body.choice));

		return null;
	},
);
