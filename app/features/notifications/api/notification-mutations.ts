"use server";

import { respond } from "@solidjs/web";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { defineMutation } from "~/form/mutation.server";
import * as NotificationRepository from "../NotificationRepository.server";
import { markAsSeenSchema } from "../notifications-schemas";
import * as queries from "./notification-queries";

/** Marks the viewer's notifications as seen. The caller refreshes the notification peek, `/notifications` is refreshed here. */
export const markNotificationsSeen = defineMutation(
	markAsSeenSchema,
	async (notificationIds) => {
		const changedUserIds =
			await NotificationRepository.markOwnAsSeen(notificationIds);
		// so the unseen dot clears on the user's other open tabs and devices too
		ChatSystemMessage.notifyNotificationsChanged(changedUserIds);

		return respond(null, { revalidate: [queries.notifications.key] });
	},
);
