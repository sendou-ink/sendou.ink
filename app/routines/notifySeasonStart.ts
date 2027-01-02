import * as Seasons from "../features/mmr/core/Seasons";
import * as SkillRepository from "../features/mmr/SkillRepository.server";
import { notify } from "../features/notifications/core/notify.server";
import * as NotificationRepository from "../features/notifications/NotificationRepository.server";
import { Routine } from "./routine.server";

export const NotifySeasonStartRoutine = new Routine({
	name: "NotifySeasonStart",
	func: async () => {
		const season = Seasons.current();

		// old notifications get deleted after 14 days, make sure we don't send the same notification twice
		if (
			!season ||
			Temporal.Instant.compare(
				season.starts,
				Temporal.Now.instant().subtract({ hours: 24 * 7 }),
			) < 0
		) {
			return;
		}

		const seasonNotifications =
			await NotificationRepository.findAllByType("SEASON_STARTED");

		if (
			seasonNotifications.some(
				(notification) => notification.meta.seasonNth === season.nth,
			)
		) {
			return;
		}

		const lastSeasonsPlayerIds = (
			await SkillRepository.findLatestUserSkillsBySeason(season.nth - 1)
		)
			.filter((skill) => skill.matchesCount > 0)
			.map((skill) => skill.userId as number);

		await notify({
			notification: {
				type: "SEASON_STARTED",
				meta: {
					seasonNth: season.nth,
				},
			},
			userIds: lastSeasonsPlayerIds,
		});
	},
});
