import { requireUser } from "~/features/auth/core/user.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { idObject } from "~/utils/schema";

export const POST = defineHandler(
	{ params: idObject },
	async ({ params: { id: roomId } }) => {
		const user = requireUser();

		await resolveNotifications({
			userIds: [user.id],
			type: "CHAT_MENTION",
			meta: { roomId },
		});

		return null;
	},
);
