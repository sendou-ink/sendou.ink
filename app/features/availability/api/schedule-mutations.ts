"use server";

import { reload, respond } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import { refreshUser } from "~/features/auth/core/user-context.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { loaderRevalidationKey } from "~/glue/route-table";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as AvailabilityRepository from "../AvailabilityRepository.server";
import { AVAILABILITY } from "../availability-constants";
import {
	saveScheduleVisibilitySchema,
	saveWeekSchema,
} from "../availability-schemas";
import * as Availability from "../core/Availability";
import * as DayTrack from "../core/DayTrack";
import * as ScheduleVisibility from "../core/ScheduleVisibility";
import * as queries from "./schedule-queries";

const DAY_SECONDS = 24 * 60 * 60;

/** Saves the viewer's availability of the current or the next week, answering `{ saved: true }`. */
export const saveWeek = defineMutation(
	saveWeekSchema,
	async (week, { user }) => {
		const now = new Date();
		// not the cookie's: it may have changed since the editor was rendered
		const { timezone } = week;
		const weekStartsAt = Availability.localToTimestamp({
			date: week.days[0].date,
			time: "00:00",
			timezone,
		});

		errorToastIfFalsy(
			R.range(0, AVAILABILITY.WEEK_HORIZON).some(
				(weekOffset) =>
					Availability.weekStartsAt(now, timezone, weekOffset) === weekStartsAt,
			),
			"Only the current and the next week can be saved",
		);
		errorToastIfFalsy(
			week.days.every(
				(day, dayIndex) =>
					day.date ===
					Availability.dateInTimezone(
						weekStartsAt + dayIndex * DAY_SECONDS + DAY_SECONDS / 2,
						timezone,
					),
			),
			"Days do not form one week",
		);

		await AvailabilityRepository.upsertOwnWeek({
			weekStartsAt,
			timezone,
			// normalized so ranges overlapping across midnight land as one slot
			slots: Availability.normalize(
				week.days.flatMap((day) =>
					day.ranges.map((range) => ({
						startsAt: DayTrack.dayMinutesToTimestamp({
							date: day.date,
							minutes: range.start,
							timezone,
						}),
						endsAt: DayTrack.dayMinutesToTimestamp({
							date: day.date,
							minutes: range.end,
							timezone,
						}),
					})),
				),
			),
			dayNotes: week.days.flatMap((day) =>
				day.note ? [{ date: day.date, text: day.note }] : [],
			),
		});

		await resolveNotifications({
			userIds: [user.id],
			type: "SCHEDULE_TEAM_REMINDER",
		});

		return respond(
			{ saved: true as const },
			{ revalidate: [queries.mySchedule.key] },
		);
	},
);

/** Hides the nudge to fill in next week's schedule until the week after. */
export const dismissScheduleNudge = defineMutation(v.void(), async () => {
	const timezone = getViewerTimezone() ?? "UTC";
	await UserRepository.updateOwnPreferences({
		scheduleNudgeDismissedWeekStartsAt: Availability.weekStartsAt(
			new Date(),
			timezone,
			1,
		),
	});
	await refreshUser();

	return reload({ revalidate: [loaderRevalidationKey("root")] });
});

/** Sets who the viewer's schedule is shared with: their friends and the picked teams of theirs. */
export const saveScheduleVisibility = defineFormMutation(
	saveScheduleVisibilitySchema,
	async ({ sharedWith }, { user }) => {
		const teams = await TeamRepository.findAllByMemberUserId(user.id);

		await UserRepository.updateOwnPreferences({
			scheduleVisibility: ScheduleVisibility.fromSelection({
				sharedWith,
				teams,
			}),
		});
		await refreshUser();

		return reload({ revalidate: [loaderRevalidationKey("root")] });
	},
);
