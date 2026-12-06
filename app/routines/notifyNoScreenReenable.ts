import * as MatchProfileRepository from "../features/match-profile/MatchProfileRepository.server";
import { notify } from "../features/notifications/core/notify.server";
import * as NotificationRepository from "../features/notifications/NotificationRepository.server";
import { Routine } from "./routine.server";

/**
 * Tells everyone who avoids Splattercolor Screen by the old setting to enable the one replacing it.
 * Sent again once the previous notification has been cleaned up (14 days), as a reminder to those
 * still on the old setting. Goes away together with `User.noScreen`.
 */
export const NotifyNoScreenReenableRoutine = new Routine({
	name: "NotifyNoScreenReenable",
	func: async () => {
		const sentNotifications =
			await NotificationRepository.findAllByType("NO_SCREEN_REENABLE");
		if (sentNotifications.length > 0) return;

		await notify({
			userIds: await MatchProfileRepository.findAllOldNoScreenUserIds(),
			notification: { type: "NO_SCREEN_REENABLE" },
		});
	},
});
