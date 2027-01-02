import { addWeeks } from "date-fns";
import * as R from "remeda";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as AvailabilityWeekFactory from "~/db/seed/factories/AvailabilityWeekFactory";
import * as TeamEventFactory from "~/db/seed/factories/TeamEventFactory";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { viewerTimezoneAsyncLocalStorage } from "~/features/timezone/timezone-context.server";
import { callMutation } from "~/utils/Test";
import * as mutations from "../api/schedule-mutations";
import { AVAILABILITY } from "../availability-constants";
import { saveWeekSchema } from "../availability-schemas";
import * as Availability from "./Availability";
import * as ScheduleViews from "./ScheduleViews.server";

const users = UserFactory.pool();
const viewerId = () => users.id(3);
// whose schedules are read: a roster's members, two friends of the viewer or a tournament player
const memberId = () => users.id(1);
const teammateId = () => users.id(2);
const friendId = () => users.id(1);
const otherFriendId = () => users.id(2);
const playerId = () => users.id(1);

const TIMEZONE = "UTC";
const HELSINKI = "Europe/Helsinki";
const DAY_HOURS = 24;

const currentWeekStartsAt = () =>
	Availability.weekStartsAt(Temporal.Now.instant(), HELSINKI);

describe("ScheduleViews.myScheduleData", () => {
	const saveWeek = (
		week: Parameters<typeof mutations.saveWeek>[0],
		{ user }: { user: "regular" },
	) => callMutation(() => mutations.saveWeek(week), { user });

	const weekDays = () =>
		daysOfWeekStarting(
			Availability.weekStartsAt(Temporal.Now.instant(), TIMEZONE, 1),
			TIMEZONE,
		);

	// editor with both expanders open: 06:00 -> 06:00 the next day
	const WHOLE_TRACK = { start: 6 * 60, end: 30 * 60 };
	const FRIDAY = 4;
	const SATURDAY = 5;

	// Tuesday of the week whose Saturday night has the fall-back transition (Sun 2026-10-25 04:00 -> 03:00)
	const NOW = Temporal.Instant.from("2026-10-20T12:00Z");
	const SATURDAY_NIGHT = { start: 22 * 60, end: 28 * 60 };

	const inViewerTimezone = <T>(fn: () => Promise<T>) =>
		viewerTimezoneAsyncLocalStorage.run({ timezone: HELSINKI }, fn);

	const currentWeekDays = () =>
		daysOfWeekStarting(Availability.weekStartsAt(NOW, HELSINKI), HELSINKI);

	const NEW_YORK = "America/New_York";

	const inNewYork = <T>(fn: () => Promise<T>) =>
		viewerTimezoneAsyncLocalStorage.run({ timezone: NEW_YORK }, fn);

	test("reads back a day painted right after another day's range that reaches into it", async () => {
		const user = await UserFactory.createRegular();
		const days = weekDays();
		days[FRIDAY].ranges = [{ start: 20 * 60, end: 30 * 60 }];
		days[SATURDAY].ranges = [{ start: 6 * 60, end: 10 * 60 }];

		const response = await saveWeek(
			{ days, timezone: TIMEZONE },
			{ user: "regular" },
		);
		expect(response).toEqual({ saved: true });

		const data = await ScheduleViews.myScheduleData(user.id);
		const nextWeek = data.weeks[1];

		expect(nextWeek.days[FRIDAY].ranges).toEqual([
			{ start: 20 * 60, end: 30 * 60 },
		]);
		expect(nextWeek.days[SATURDAY].ranges).toEqual([
			{ start: 6 * 60, end: 10 * 60 },
		]);
	});

	test("reads back a weekend painted as whole tracks", async () => {
		const user = await UserFactory.createRegular();
		const days = weekDays();
		days[FRIDAY].ranges = [WHOLE_TRACK];
		days[SATURDAY].ranges = [WHOLE_TRACK];

		const response = await saveWeek(
			{ days, timezone: TIMEZONE },
			{ user: "regular" },
		);
		expect(response).toEqual({ saved: true });

		const data = await ScheduleViews.myScheduleData(user.id);
		const nextWeek = data.weeks[1];

		expect(nextWeek.days[SATURDAY].ranges).toEqual([WHOLE_TRACK]);
	});

	test("reads a weekend painted as whole tracks back in a shape that can be saved again", async () => {
		const user = await UserFactory.createRegular();
		const days = weekDays();
		days[FRIDAY].ranges = [WHOLE_TRACK];
		days[SATURDAY].ranges = [WHOLE_TRACK];

		await saveWeek({ days, timezone: TIMEZONE }, { user: "regular" });

		const data = await ScheduleViews.myScheduleData(user.id);
		const nextWeek = data.weeks[1];

		const resubmission = v.safeParse(saveWeekSchema, {
			days: nextWeek.days,
			timezone: data.timezone,
		});
		expect(resubmission.success).toBe(true);
	});

	describe("across the DST fall-back night", () => {
		beforeEach(() => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(NOW.epochMilliseconds);
		});
		afterEach(() => {
			vi.useRealTimers();
		});

		test("reads Saturday 22:00-04:00 back as painted", async () => {
			const user = await UserFactory.createRegular();
			const days = currentWeekDays();
			days[SATURDAY].ranges = [SATURDAY_NIGHT];

			const response = await inViewerTimezone(() =>
				saveWeek({ days, timezone: HELSINKI }, { user: "regular" }),
			);
			expect(response).toEqual({ saved: true });

			const data = await inViewerTimezone(() =>
				ScheduleViews.myScheduleData(user.id),
			);

			expect(data.weeks[0].days[SATURDAY].ranges).toEqual([SATURDAY_NIGHT]);
		});

		test("keeps the week as it is when it is saved again untouched", async () => {
			const user = await UserFactory.createRegular();
			const days = currentWeekDays();
			days[SATURDAY].ranges = [SATURDAY_NIGHT];

			await inViewerTimezone(() =>
				saveWeek({ days, timezone: HELSINKI }, { user: "regular" }),
			);
			const firstRead = await inViewerTimezone(() =>
				ScheduleViews.myScheduleData(user.id),
			);

			await inViewerTimezone(() =>
				saveWeek(
					{
						days: firstRead.weeks[0].days,
						timezone: firstRead.timezone,
					},
					{ user: "regular" },
				),
			);
			const secondRead = await inViewerTimezone(() =>
				ScheduleViews.myScheduleData(user.id),
			);

			expect(secondRead.weeks[0].days[SATURDAY].ranges).toEqual(
				firstRead.weeks[0].days[SATURDAY].ranges,
			);
		});
	});

	describe("in the hour around a DST change of the viewer's timezone, with the server in UTC", () => {
		const nearDstChange = [
			{
				why: "first hour of the Monday of the fall-back week (Mon 2026-10-26 00:30 EDT)",
				now: "2026-10-26T04:30:00Z",
			},
			{
				why: "last hour of the Sunday before the spring-forward week (Sun 2026-03-01 23:30 EST)",
				now: "2026-03-02T04:30:00Z",
			},
		];

		beforeEach(() => {
			vi.stubEnv("TZ", "UTC");
			vi.useFakeTimers({ toFake: ["Date"] });
		});
		afterEach(() => {
			vi.useRealTimers();
			vi.unstubAllEnvs();
		});

		test.each(nearDstChange)(
			"shows the week after the current one as the next week: $why",
			async ({ now }) => {
				vi.setSystemTime(new Date(now));
				const user = await UserFactory.createRegular();

				const data = await inNewYork(() =>
					ScheduleViews.myScheduleData(user.id),
				);

				const currentWeek = Availability.weekRange(
					new Date(now).toTemporalInstant(),
					NEW_YORK,
				);
				expect(data.weeks[0].weekStartsAt).toEqual(currentWeek.startsAt);
				expect(data.weeks[1].weekStartsAt).toEqual(currentWeek.endsAt);
			},
		);

		test.each(nearDstChange)("saves the next week: $why", async ({ now }) => {
			vi.setSystemTime(new Date(now));
			await UserFactory.createRegular();
			const nextWeekStartsAt = Availability.weekRange(
				new Date(now).toTemporalInstant(),
				NEW_YORK,
			).endsAt;

			const response = await inNewYork(() =>
				saveWeek(
					{
						days: daysOfWeekStarting(nextWeekStartsAt, NEW_YORK),
						timezone: NEW_YORK,
					},
					{ user: "regular" },
				),
			);

			expect(response).toEqual({ saved: true });
		});
	});
});

describe("ScheduleViews.friendWeeks", () => {
	const nextWeekStartsAt = () =>
		Availability.weekStartsAt(
			addWeeks(new Date(), 1).toTemporalInstant(),
			HELSINKI,
		);

	const weeksOf = async (userId: number) => {
		const schedules = await ScheduleViews.friendWeeks({
			userIds: [friendId(), otherFriendId()],
			timezone: HELSINKI,
			viewerId: viewerId(),
		});

		return schedules.get(userId);
	};

	beforeEach(async () => {
		await users.create(3);
	});

	test("leaves out a user who reported neither week", async () => {
		await AvailabilityWeekFactory.create({
			userId: friendId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
		});

		expect(await weeksOf(otherFriendId())).toBeUndefined();
	});

	test("leaves out a user not sharing their schedule with the viewer", async () => {
		await AvailabilityWeekFactory.create({
			userId: friendId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
		});
		await UserFactory.grant(friendId(), {
			preferences: { scheduleVisibility: { friends: false, teamIds: [] } },
		});

		expect(await weeksOf(friendId())).toBeUndefined();
	});

	test("marks the week they filled in as reported and the other one not", async () => {
		await AvailabilityWeekFactory.create({
			userId: friendId(),
			weekStartsAt: nextWeekStartsAt(),
			timezone: HELSINKI,
		});

		expect(
			(await weeksOf(friendId()))?.map((week) => [week.week, week.reported]),
		).toEqual([
			["current", false],
			["next", true],
		]);
	});

	test("buckets the reported ranges into the days they start on", async () => {
		const wednesdayEvening = {
			startsAt: currentWeekStartsAt().add({ hours: 2 * DAY_HOURS + 18 }),
			endsAt: currentWeekStartsAt().add({ hours: 2 * DAY_HOURS + 22 }),
		};
		await AvailabilityWeekFactory.create({
			userId: friendId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [wednesdayEvening],
		});

		const days = (await weeksOf(friendId()))?.[0].days;

		expect(days?.flatMap((day) => day.ranges)).toEqual([wednesdayEvening]);
		expect(days?.[2].ranges).toEqual([wednesdayEvening]);
	});

	test("cuts a commitment out of the reported ranges", async () => {
		const slot = {
			startsAt: currentWeekStartsAt().add({ hours: 18 }),
			endsAt: currentWeekStartsAt().add({ hours: 22 }),
		};
		await AvailabilityWeekFactory.create({
			userId: friendId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [slot],
		});
		const team = await TeamFactory.create({
			memberUserIds: [friendId(), otherFriendId()],
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: friendId(),
			name: "VoD review",
			startsAt: slot.startsAt.add({ hours: 1 }),
			endsAt: slot.endsAt,
		});

		const day = (await weeksOf(friendId()))?.[0].days[0];

		expect(day?.ranges).toEqual([
			{ startsAt: slot.startsAt, endsAt: slot.startsAt.add({ hours: 1 }) },
		]);
	});
});

describe("ScheduleViews.registrationAvailability", () => {
	const tournamentStartingAt = (startsAt: Temporal.Instant) => ({
		id: 1,
		name: "In The Zone",
		organizationId: null,
		startsAt,
		minMembersPerTeam: 4,
		bracketTypes: ["single_elimination" as const],
		teamCount: 8,
	});

	const availabilityFor = (startsAt: Temporal.Instant) =>
		ScheduleViews.registrationAvailability({
			tournament: tournamentStartingAt(startsAt),
			userIds: [playerId()],
			timezone: TIMEZONE,
			viewerId: viewerId(),
		});

	beforeEach(async () => {
		await users.create(3);
	});

	test("computes nothing for a tournament past the reportable horizon", async () => {
		const startsAt = weekStartsAtIn(AVAILABILITY.WEEK_HORIZON).add({
			hours: 18,
		});

		const result = await availabilityFor(startsAt);

		expect(result.window).toBeNull();
		expect(result.entries).toBeNull();
		expect(result.beyondHorizon?.opensAt).toEqual(
			Availability.weekStartsAt(
				startsAt.subtract({ hours: 7 * DAY_HOURS }),
				TIMEZONE,
			),
		);
	});

	test("computes availability for a tournament on the last day still within the horizon", async () => {
		const startsAt = weekStartsAtIn(AVAILABILITY.WEEK_HORIZON).subtract({
			hours: 1,
		});

		const result = await availabilityFor(startsAt);

		expect(result.beyondHorizon).toBeNull();
		expect(result.window?.startsAt).toBe(startsAt);
		expect(result.entries).toHaveLength(1);
	});

	test("reads as unknown for a player not sharing their schedule", async () => {
		const weekStartsAt = weekStartsAtIn(1);
		const startsAt = weekStartsAt.add({ hours: 2 * DAY_HOURS + 18 });
		await AvailabilityWeekFactory.create({
			userId: playerId(),
			weekStartsAt,
			timezone: TIMEZONE,
			slots: [{ startsAt, endsAt: startsAt.add({ hours: 6 }) }],
			dayNotes: [
				{
					date: Availability.dateInTimezone(startsAt, TIMEZONE),
					text: "Have to leave by 21",
				},
			],
		});
		await UserFactory.grant(playerId(), {
			preferences: { scheduleVisibility: { friends: false, teamIds: [] } },
		});

		const result = await availabilityFor(startsAt);

		expect(result.entries?.[0].availability.status).toBe("unknown");
		expect(result.entries?.[0].notes).toEqual([]);
	});

	test("returns only the day notes falling inside the tournament's window", async () => {
		const weekStartsAt = weekStartsAtIn(1);
		const startsAt = weekStartsAt.add({ hours: 2 * DAY_HOURS + 18 });
		const dateOfDay = (dayIndex: number) =>
			Availability.dateInTimezone(
				weekStartsAt.add({ hours: dayIndex * DAY_HOURS + 12 }),
				TIMEZONE,
			);
		await AvailabilityWeekFactory.create({
			userId: playerId(),
			weekStartsAt,
			timezone: TIMEZONE,
			dayNotes: [
				{ date: dateOfDay(2), text: "Have to leave by 21" },
				{ date: dateOfDay(5), text: "Away for the weekend" },
			],
		});

		const result = await availabilityFor(startsAt);

		expect(result.entries?.[0].notes).toEqual(["Have to leave by 21"]);
	});

	describe("with Sunday night painted on this week's Sunday track until Monday 06:00", () => {
		beforeEach(async () => {
			await createSundayNightIntoMondayWeeks(playerId());
		});

		test.each([
			{ why: "starting Monday 00:30", minutesIntoMonday: 30 },
			{ why: "starting Monday 02:00", minutesIntoMonday: 120 },
		])(
			"counts the player available for a tournament $why",
			async ({ minutesIntoMonday }) => {
				const result = await availabilityFor(
					weekStartsAtIn(1).add({ minutes: minutesIntoMonday }),
				);

				expect(result.entries?.[0].availability.status).toBe("available");
			},
		);
	});
});

describe("ScheduleViews.rosterScheduleData", () => {
	const dataOf = (userIds: Array<number>) =>
		ScheduleViews.rosterScheduleData({
			userIds,
			timezone: HELSINKI,
			viewerId: viewerId(),
		});

	const memberOf = async (userId: number) =>
		(await dataOf([userId])).members.find((member) => member.userId === userId);

	beforeEach(async () => {
		await users.create(3);
	});

	test("lays out the current and the next week as seven days each", async () => {
		const { weeks } = await dataOf([memberId()]);

		expect(weeks).toHaveLength(2);
		expect(weeks[0].startsAt).toEqual(currentWeekStartsAt());
		expect(weeks[1].startsAt).toEqual(weeks[0].endsAt);

		for (const week of weeks) {
			expect(week.days).toHaveLength(7);
			expect(week.days[0].startsAt).toEqual(week.startsAt);
			expect(week.days[6].endsAt).toBe(week.endsAt);
		}
	});

	test("keeps an entry for a member not sharing their schedule, with nothing in it", async () => {
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [
				{
					startsAt: currentWeekStartsAt().add({ hours: 18 }),
					endsAt: currentWeekStartsAt().add({ hours: 22 }),
				},
			],
		});
		await UserFactory.grant(memberId(), {
			preferences: { scheduleVisibility: { friends: false, teamIds: [] } },
		});

		expect(await memberOf(memberId())).toEqual({
			userId: memberId(),
			reportedWeekStarts: [],
			ranges: [],
		});
	});

	test("reports which of the weeks the member has filled in", async () => {
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
		});

		expect((await memberOf(memberId()))?.reportedWeekStarts).toEqual([
			currentWeekStartsAt(),
		]);
	});

	test("cuts a commitment out of the reported availability", async () => {
		const slot = {
			startsAt: currentWeekStartsAt().add({ hours: 18 }),
			endsAt: currentWeekStartsAt().add({ hours: 22 }),
		};
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [slot],
		});
		const team = await TeamFactory.create({
			memberUserIds: [memberId(), teammateId()],
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "VoD review",
			startsAt: slot.startsAt.add({ hours: 1 }),
			endsAt: slot.startsAt.add({ hours: 2 }),
		});

		const member = await memberOf(memberId());

		expect(member?.ranges).toEqual([
			{ startsAt: slot.startsAt, endsAt: slot.startsAt.add({ hours: 1 }) },
			{ startsAt: slot.startsAt.add({ hours: 2 }), endsAt: slot.endsAt },
		]);
	});

	test("returns a member with nothing reported as an empty week", async () => {
		expect(await memberOf(memberId())).toEqual({
			userId: memberId(),
			reportedWeekStarts: [],
			ranges: [],
		});
	});
});

describe("ScheduleViews.windowSchedules", () => {
	const window = (id: number, from: number, to: number) => ({
		id,
		startsAt: currentWeekStartsAt().add({ hours: from }),
		endsAt: currentWeekStartsAt().add({ hours: to }),
	});

	const schedulesOf = async (
		windows: Array<ReturnType<typeof window>>,
		userIds: Array<number> = [memberId()],
	) =>
		ScheduleViews.windowSchedules({ windows, userIds, viewerId: viewerId() });

	beforeEach(async () => {
		await users.create(3);
	});

	test("reports what the member has free inside the window", async () => {
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [
				{
					startsAt: currentWeekStartsAt().add({ hours: 18 }),
					endsAt: currentWeekStartsAt().add({ hours: 22 }),
				},
			],
		});

		const [schedules] = await schedulesOf([window(1, 20, 23)]);

		expect(schedules.members).toEqual([
			{
				userId: memberId(),
				reported: true,
				ranges: [
					{
						startsAt: currentWeekStartsAt().add({ hours: 20 }),
						endsAt: currentWeekStartsAt().add({ hours: 22 }),
					},
				],
				busy: [],
			},
		]);
	});

	test("keeps an entry for a member not sharing their schedule, with nothing in it", async () => {
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [
				{
					startsAt: currentWeekStartsAt().add({ hours: 18 }),
					endsAt: currentWeekStartsAt().add({ hours: 22 }),
				},
			],
		});
		await UserFactory.grant(memberId(), {
			preferences: { scheduleVisibility: { friends: false, teamIds: [] } },
		});

		const [schedules] = await schedulesOf([window(1, 20, 23)]);

		expect(schedules.members).toEqual([
			{ userId: memberId(), reported: false, ranges: [], busy: [] },
		]);
	});

	test("cuts a commitment out of the availability and reports it", async () => {
		await AvailabilityWeekFactory.create({
			userId: memberId(),
			weekStartsAt: currentWeekStartsAt(),
			timezone: HELSINKI,
			slots: [
				{
					startsAt: currentWeekStartsAt().add({ hours: 18 }),
					endsAt: currentWeekStartsAt().add({ hours: 22 }),
				},
			],
		});
		const team = await TeamFactory.create({
			memberUserIds: [memberId(), teammateId()],
		});
		await TeamEventFactory.create({
			teamId: team.id,
			authorId: memberId(),
			name: "VoD review",
			startsAt: currentWeekStartsAt().add({ hours: 19 }),
			endsAt: currentWeekStartsAt().add({ hours: 20 }),
		});

		const [schedules] = await schedulesOf([window(1, 18, 22)]);

		expect(schedules.members[0].ranges).toEqual([
			{
				startsAt: currentWeekStartsAt().add({ hours: 18 }),
				endsAt: currentWeekStartsAt().add({ hours: 19 }),
			},
			{
				startsAt: currentWeekStartsAt().add({ hours: 20 }),
				endsAt: currentWeekStartsAt().add({ hours: 22 }),
			},
		]);
		expect(schedules.members[0].busy).toHaveLength(1);
	});

	test("marks a week the member never filled in as not reported", async () => {
		const [schedules] = await schedulesOf([window(1, 18, 20)]);

		expect(schedules.members[0].reported).toBe(false);
	});

	test("includes the previous week's Sunday night running past Monday 01:00", async () => {
		await createSundayNightIntoMondayWeeks(memberId());
		const mondayWindow = {
			id: 1,
			startsAt: weekStartsAtIn(1).add({ hours: 2 }),
			endsAt: weekStartsAtIn(1).add({ hours: 3, minutes: 30 }),
		};

		const [schedules] = await schedulesOf([mondayWindow]);

		expect(schedules.members[0].ranges).toEqual([
			{ startsAt: mondayWindow.startsAt, endsAt: mondayWindow.endsAt },
		]);
	});

	test("leaves out a window past the reportable horizon", async () => {
		const beyond = 24 * 7 * (AVAILABILITY.WEEK_HORIZON + 1);

		expect(await schedulesOf([window(1, beyond, beyond + 2)])).toEqual([]);
	});
});

function weekStartsAtIn(weeksFromNow: number) {
	return Availability.weekStartsAt(
		addWeeks(new Date(), weeksFromNow).toTemporalInstant(),
		TIMEZONE,
	);
}

/** This week's Sunday 22:00 → Monday 06:00 painted on Sunday's track, and a Tuesday evening next week. */
async function createSundayNightIntoMondayWeeks(userId: number) {
	const thisWeek = weekStartsAtIn(0);
	const nextWeek = weekStartsAtIn(1);

	await AvailabilityWeekFactory.create({
		userId,
		weekStartsAt: thisWeek,
		timezone: TIMEZONE,
		slots: [
			{
				startsAt: thisWeek.add({ hours: 6 * DAY_HOURS + 22 }),
				endsAt: nextWeek.add({ hours: 6 }),
			},
		],
	});
	await AvailabilityWeekFactory.create({
		userId,
		weekStartsAt: nextWeek,
		timezone: TIMEZONE,
		slots: [
			{
				startsAt: nextWeek.add({ hours: DAY_HOURS + 18 }),
				endsAt: nextWeek.add({ hours: DAY_HOURS + 22 }),
			},
		],
	});
}

function daysOfWeekStarting(weekStartsAt: Temporal.Instant, timezone: string) {
	return R.range(0, 7).map((dayIndex) => ({
		date: Availability.dateInTimezone(
			weekStartsAt.add({ hours: dayIndex * DAY_HOURS + 12 }),
			timezone,
		),
		ranges: [] as Array<{ start: number; end: number }>,
		note: "",
	}));
}
