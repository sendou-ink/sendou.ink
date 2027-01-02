import { query } from "@solidjs/router";
import * as R from "remeda";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as eventsQueries from "~/features/calendar/api/events-queries";
import * as rootQueries from "~/features/layout/api/root-queries";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as scrimPostQueries from "~/features/scrims/api/scrim-post-queries";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType, isTeamMember } from "~/features/team/team-utils";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import { isBefore } from "~/utils/dates";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import * as AvailabilityRepository from "../AvailabilityRepository.server";
import { AVAILABILITY } from "../availability-constants";
import type { BusyBlock, TimeRange } from "../availability-types";
import * as Availability from "../core/Availability";
import * as Schedules from "../core/Schedules.server";
import * as ScheduleViews from "../core/ScheduleViews.server";
import * as ScheduleWeek from "../core/ScheduleWeek";

export type TeamScheduleData = Awaited<ReturnType<typeof teamSchedule>>;

/** The viewer's own schedule for its editor on `/events`, with their teams: the audiences of its visibility picker alongside their friends. */
export const mySchedule = query(async () => {
	"use server";

	const user = requireUser();

	const teams = await TeamRepository.findAllByMemberUserId(user.id);

	return {
		schedule: await ScheduleViews.myScheduleData(user.id),
		teams: teams.map((team) => ({ id: team.id, name: team.name })),
	};
}, "mySchedule");

/**
 * The weeks of the team's schedule page as the viewer, one of its members, sees them in their timezone: each member's
 * availability they share with the viewer, the windows the team can play in and its events. `weeks` is `null` for
 * a viewer who is not a member. Marks the viewer's notifications of the team's new events read.
 */
export const teamSchedule = query(async (customUrl: string) => {
	"use server";

	const team = notFoundIfNullish(
		typeof customUrl === "string"
			? await TeamRepository.findByCustomUrl(customUrl)
			: null,
	);

	const user = getUser();
	if (!user || !isTeamMember({ team, user })) {
		return { weeks: null };
	}

	await resolveNotifications({
		userIds: [user.id],
		type: "TEAM_EVENT_ADDED",
		meta: { teamCustomUrl: team.customUrl },
	});

	const members = team.members;
	const timezone = getViewerTimezone() ?? "UTC";
	const now = Temporal.Now.instant();

	const horizon = {
		startsAt: Availability.weekRange(now, timezone).startsAt,
		endsAt: Availability.weekRange(now, timezone, AVAILABILITY.WEEK_HORIZON - 1)
			.endsAt,
	};
	const { reportedWeeks, busyByUserId } = await Schedules.findVisibleByUserIds({
		userIds: members.map((member) => member.id),
		viewerId: user.id,
		...horizon,
	});
	// team events are the team's own data, visible to every member no matter what they share
	const teamEvents = await AvailabilityRepository.findTeamEventsByTeamId({
		teamId: team.id,
		...horizon,
	});

	const playerIds = members
		.filter((member) => getMemberRoleType(member) !== "OTHER")
		.map((member) => member.id);

	return {
		weeks: R.range(0, AVAILABILITY.WEEK_HORIZON).map((weekOffset) =>
			weekView({
				range: Availability.weekRange(now, timezone, weekOffset),
				timezone,
				memberIds: members.map((member) => member.id),
				playerIds,
				reportedWeeks,
				busyByUserId,
				teamEvents,
			}),
		),
	};
}, "teamSchedule");

/**
 * What a change to the viewer's own upcoming events (signing up, a scrim, a team event…) changes: `/events`, the
 * schedules they are busy in (the new scrim form's included) and the sidebar.
 */
export const OWN_EVENTS_KEYS = [
	eventsQueries.userEvents.key,
	mySchedule.key,
	teamSchedule.key,
	scrimPostQueries.scrimPostForm.key,
	rootQueries.layoutData.key,
];

type TeamEventRow = Awaited<
	ReturnType<typeof AvailabilityRepository.findTeamEventsByTeamId>
>[number];

function weekView({
	range,
	timezone,
	memberIds,
	playerIds,
	reportedWeeks,
	busyByUserId,
	teamEvents,
}: {
	range: TimeRange;
	timezone: string;
	memberIds: Array<number>;
	playerIds: Array<number>;
	reportedWeeks: Array<ScheduleWeek.ReportedWeek>;
	busyByUserId: Map<number, Array<BusyBlock>>;
	teamEvents: Array<TeamEventRow>;
}) {
	const { minPlayers, windows } = ScheduleWeek.teamWindows({
		range,
		playerIds,
		reportedWeeks,
		busyByUserId,
	});

	const days = ScheduleWeek.days(range, timezone).map((day) => ({
		...day,
		/** Local midnight starting the day. */
		startsAt: Availability.localToInstant({
			date: day.date,
			time: "00:00",
			timezone,
		}),
		windowTier: ScheduleWeek.bestWindowTierOfDay({
			date: day.date,
			windows,
			timezone,
		}),
	}));

	const members = memberIds.map((userId) =>
		ScheduleWeek.memberRow({
			userId,
			days,
			timezone,
			reportedWeeks,
			range,
			busy: busyByUserId.get(userId) ?? [],
		}),
	);

	return {
		startsAt: range.startsAt,
		weekNumber: ScheduleWeek.weekNumber(range, timezone),
		/** The viewer's, which the days are laid out in. */
		timezone,
		days,
		members,
		windows: windows.map((window) => R.omit(window, ["userIds"])),
		minPlayers,
		teamEvents: teamEvents.filter(
			(event) =>
				!isBefore(event.startsAt, range.startsAt) &&
				isBefore(event.startsAt, range.endsAt),
		),
	};
}
