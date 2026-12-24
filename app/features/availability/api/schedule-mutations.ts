"use server";

import { reload, respond } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import * as rootQueries from "~/features/layout/api/root-queries";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { errorToastIfFalsy, notFoundIfNullish } from "~/utils/remix.server";
import * as AvailabilityRepository from "../AvailabilityRepository.server";
import { AVAILABILITY } from "../availability-constants";
import {
	addTeamEventSchema,
	deleteTeamEventSchema,
	editTeamEventSchema,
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

		const isNextWeek =
			weekStartsAt === Availability.weekStartsAt(now, timezone, 1);

		return respond(
			{ saved: true as const },
			{
				revalidate: [
					queries.mySchedule.key,
					queries.teamSchedule.key,
					// the sidebar's nudge to fill in the next week
					...(isNextWeek ? [rootQueries.layoutData.key] : []),
				],
			},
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

	return reload({
		revalidate: [rootQueries.viewer.key, rootQueries.layoutData.key],
	});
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

		return reload({ revalidate: [rootQueries.viewer.key] });
	},
);

/** Adds an event to the team's schedule, by one who can edit the team, notifying its other participants. */
export const addTeamEvent = defineFormMutation(
	addTeamEventSchema,
	async (event, { user }) => {
		const team = await editableTeam(event.customUrl);

		const startsAt = dateToDatabaseTimestamp(event.startsAt);
		const participantUserIds = validatedParticipantUserIds(event, team);

		await AvailabilityRepository.insertTeamEvent({
			teamId: team.id,
			name: event.name,
			startsAt,
			endsAt: startsAt + Number(event.duration) * 60,
			participantUserIds,
		});

		await notify({
			userIds: team.members
				.filter(
					(member) =>
						member.id !== user.id &&
						(!participantUserIds || participantUserIds.includes(member.id)),
				)
				.map((member) => member.id),
			notification: {
				type: "TEAM_EVENT_ADDED",
				meta: {
					eventName: event.name,
					teamName: team.name,
					teamCustomUrl: team.customUrl,
				},
				pictureUrl: team.avatarUrl ?? undefined,
			},
		});

		return reload({ revalidate: queries.OWN_EVENTS_KEYS });
	},
);

/** Saves the edited event of the team's schedule. */
export const editTeamEvent = defineFormMutation(
	editTeamEventSchema,
	async (values) => {
		const team = await editableTeam(values.customUrl);
		const event = await teamEvent(values.eventId, team.id);

		const startsAt = dateToDatabaseTimestamp(values.startsAt);

		await AvailabilityRepository.updateTeamEvent({
			id: event.id,
			name: values.name,
			startsAt,
			endsAt: startsAt + Number(values.duration) * 60,
			participantUserIds: validatedParticipantUserIds(values, team),
		});

		return reload({ revalidate: queries.OWN_EVENTS_KEYS });
	},
);

/** Deletes an event of the team's schedule. */
export const deleteTeamEvent = defineMutation(
	deleteTeamEventSchema,
	async ({ customUrl, eventId }) => {
		const team = await editableTeam(customUrl);
		const event = await teamEvent(eventId, team.id);

		await AvailabilityRepository.deleteTeamEvent(event.id);

		return reload({ revalidate: queries.OWN_EVENTS_KEYS });
	},
);

type Team = NonNullable<
	Awaited<ReturnType<typeof TeamRepository.findByCustomUrl>>
>;

async function editableTeam(customUrl: string) {
	const team = notFoundIfNullish(
		await TeamRepository.findByCustomUrl(customUrl),
	);
	requirePermission(team, "EDIT");

	return team;
}

async function teamEvent(eventId: number, teamId: number) {
	const event = notFoundIfNullish(
		await AvailabilityRepository.findTeamEventById(eventId),
	);
	errorToastIfFalsy(
		event.teamId === teamId,
		"Event does not belong to the team",
	);

	return event;
}

function validatedParticipantUserIds(
	data: {
		participants: "ALL" | "SELECTED";
		participantUserIds: Array<string>;
	},
	team: Team,
) {
	if (data.participants !== "SELECTED") return undefined;

	const userIds = data.participantUserIds.map(Number);
	errorToastIfFalsy(
		userIds.every((userId) =>
			team.members.some((member) => member.id === userId),
		),
		"Participants must be members of the team",
	);

	return userIds;
}
