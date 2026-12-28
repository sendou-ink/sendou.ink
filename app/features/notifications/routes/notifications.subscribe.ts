import { requireUser } from "~/features/auth/core/user.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import * as NotificationRepository from "../NotificationRepository.server";
import { subscribeSchema } from "../notifications-schemas";

export const POST = defineHandler(
	{ body: subscribeSchema },
	async ({ body }) => {
		requireUser();

		await NotificationRepository.upsertOwnSubscription(body);

		return null;
	},
);
