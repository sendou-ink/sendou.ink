import * as R from "remeda";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as TeamFactory from "~/db/seed/factories/TeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { viewerTimezoneAsyncLocalStorage } from "~/features/timezone/timezone-context.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { timeFromNow } from "~/utils/dates";
import { assertResponseErrored, callMutation } from "~/utils/Test";
import * as AvailabilityRepository from "../AvailabilityRepository.server";
import { SCHEDULE_VISIBILITY_FRIENDS_VALUE } from "../availability-constants";
import * as Availability from "../core/Availability";
import * as ScheduleViews from "../core/ScheduleViews.server";
import * as mutations from "./schedule-mutations";

const DAY_HOURS = 24;
const TIMEZONE = "UTC";
const HELSINKI = "Europe/Helsinki";
const NEW_YORK = "America/New_York";
const THURSDAY = 3;

type Week = Parameters<typeof mutations.saveWeek>[0];

const saveWeek = (week: Week, { user }: { user: "regular" }) =>
	callMutation(() => mutations.saveWeek(week), { user });

const saveWeekError = (week: Week) =>
	saveWeek(week, { user: "regular" }).then(
		() => {
			throw new Error("Expected the week to be rejected");
		},
		(thrown: Response) => thrown,
	);

const saveScheduleVisibility = (
	values: Parameters<typeof mutations.saveScheduleVisibility>[0],
	{ user }: { user: "regular" },
) => callMutation(() => mutations.saveScheduleVisibility(values), { user });

const weekDays = (weeksFromNow: number, timezone = TIMEZONE) => {
	const weekStartsAt = Availability.weekStartsAt(
		timeFromNow({ weeks: weeksFromNow }),
		timezone,
	);

	return R.range(0, 7).map((dayIndex) => ({
		date: Availability.dateInTimezone(
			weekStartsAt.add({ hours: dayIndex * DAY_HOURS + 12 }),
			timezone,
		),
		ranges: [] as Array<{ start: number; end: number }>,
		note: "",
	}));
};

const withViewerTimezone = <T>(timezone: string | null, fn: () => Promise<T>) =>
	viewerTimezoneAsyncLocalStorage.run({ timezone }, fn);

const savedSlotsOf = async (userId: number) => {
	const weeks = await AvailabilityRepository.findAllWeeksByUserIds({
		userIds: [userId],
		startsAt: Temporal.Instant.fromEpochMilliseconds(0),
		endsAt: Temporal.Now.instant().add({ hours: 24 * 365 }),
	});

	return weeks.map((week) => ({ timezone: week.timezone, slots: week.slots }));
};

describe("saveWeek", () => {
	test("saves one spelling of a time zone sent in other letter cases", async () => {
		const user = await UserFactory.createRegular();

		await saveWeek(
			{ days: weekDays(0, HELSINKI), timezone: "eUROPE/hELSINKI" },
			{ user: "regular" },
		);

		expect((await savedSlotsOf(user.id)).map((week) => week.timezone)).toEqual([
			HELSINKI,
		]);
	});

	test("saves the current week", async () => {
		const user = await UserFactory.createRegular();

		const response = await saveWeek(
			{ days: weekDays(0), timezone: TIMEZONE },
			{ user: "regular" },
		);

		expect(response).toEqual({ saved: true });
		expect(
			await AvailabilityRepository.hasReportedWeek({
				userId: user.id,
				weekStartsAt: Availability.weekStartsAt(
					Temporal.Now.instant(),
					TIMEZONE,
				),
			}),
		).toBe(true);
	});

	test.each([
		{ why: "a week before the current one", weeksFromNow: -1 },
		{ why: "a week past the horizon", weeksFromNow: 2 },
	])("rejects $why", async ({ weeksFromNow }) => {
		await UserFactory.createRegular();

		const response = await saveWeekError({
			days: weekDays(weeksFromNow),
			timezone: TIMEZONE,
		});

		assertResponseErrored(
			response,
			"Only the current and the next week can be saved",
		);
	});

	test("rejects days that do not form one week", async () => {
		await UserFactory.createRegular();
		const days = weekDays(0);

		const response = await saveWeekError({
			days: [...days.slice(0, 6), { ...days[6], date: days[0].date }],
			timezone: TIMEZONE,
		});

		assertResponseErrored(response, "Days do not form one week");
	});

	describe("when the viewer's timezone differs from the editor's", () => {
		// a Tuesday, so the next week is the same one in every timezone used
		const NOW = Temporal.Instant.from("2026-12-08T12:00:00Z");

		beforeEach(() => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(NOW.epochMilliseconds);
		});
		afterEach(() => {
			vi.useRealTimers();
		});

		test("interprets the days in the timezone they were posted with", async () => {
			const user = await UserFactory.createRegular();
			const days = weekDays(1, HELSINKI);
			days[THURSDAY].ranges = [{ start: 20 * 60, end: 23 * 60 + 30 }];

			const response = await withViewerTimezone(NEW_YORK, () =>
				saveWeek({ days, timezone: HELSINKI }, { user: "regular" }),
			);

			expect(response).toEqual({ saved: true });
			expect(await savedSlotsOf(user.id)).toEqual([
				{
					timezone: HELSINKI,
					slots: [
						{
							startsAt: Availability.localToInstant({
								date: days[THURSDAY].date,
								time: "20:00",
								timezone: HELSINKI,
							}),
							endsAt: Availability.localToInstant({
								date: days[THURSDAY].date,
								time: "23:30",
								timezone: HELSINKI,
							}),
						},
					],
				},
			]);
		});

		test("keeps the slots of a week shown before the timezone was known and saved after", async () => {
			const user = await UserFactory.createRegular();
			const days = weekDays(1, HELSINKI);
			days[THURSDAY].ranges = [{ start: 20 * 60, end: 23 * 60 + 30 }];
			await withViewerTimezone(HELSINKI, () =>
				saveWeek({ days, timezone: HELSINKI }, { user: "regular" }),
			);
			const [savedInHelsinki] = await savedSlotsOf(user.id);

			const shownInUtc = await withViewerTimezone(null, () =>
				ScheduleViews.myScheduleData(user.id),
			);
			await withViewerTimezone(NEW_YORK, () =>
				saveWeek(
					{
						days: shownInUtc.weeks[1].days,
						timezone: shownInUtc.timezone,
					},
					{ user: "regular" },
				),
			);

			expect((await savedSlotsOf(user.id)).map((week) => week.slots)).toEqual([
				savedInHelsinki.slots,
			]);
		});
	});
});

describe("saveScheduleVisibility", () => {
	const visibilityOf = async (userId: number) =>
		(await UserRepository.findLeanById(userId))?.preferences
			?.scheduleVisibility;

	test("saves the picked friends and teams", async () => {
		const user = await UserFactory.createRegular();
		const shared = await TeamFactory.create({ memberUserIds: [user.id] });
		await TeamFactory.create({
			memberUserIds: [user.id],
			isMainTeam: false,
		});

		await saveScheduleVisibility(
			{
				sharedWith: [SCHEDULE_VISIBILITY_FRIENDS_VALUE, String(shared.id)],
			},
			{ user: "regular" },
		);

		expect(await visibilityOf(user.id)).toEqual({
			friends: true,
			teamIds: [shared.id],
		});
	});

	test("stays on the default when everything is shared, so later teams are too", async () => {
		const user = await UserFactory.createRegular();
		const team = await TeamFactory.create({ memberUserIds: [user.id] });
		await saveScheduleVisibility({ sharedWith: [] }, { user: "regular" });

		await saveScheduleVisibility(
			{
				sharedWith: [SCHEDULE_VISIBILITY_FRIENDS_VALUE, String(team.id)],
			},
			{ user: "regular" },
		);

		expect(await visibilityOf(user.id)).toBeUndefined();
	});

	test("saves sharing with friends only for a user with no teams", async () => {
		const user = await UserFactory.createRegular();

		await saveScheduleVisibility(
			{
				sharedWith: [SCHEDULE_VISIBILITY_FRIENDS_VALUE],
			},
			{ user: "regular" },
		);

		expect(await visibilityOf(user.id)).toEqual({
			friends: true,
			teamIds: [],
		});
	});

	test("saves sharing with nobody", async () => {
		const user = await UserFactory.createRegular();
		await TeamFactory.create({ memberUserIds: [user.id] });

		await saveScheduleVisibility({ sharedWith: [] }, { user: "regular" });

		expect(await visibilityOf(user.id)).toEqual({
			friends: false,
			teamIds: [],
		});
	});

	test("drops a team the user is not a member of", async () => {
		const user = await UserFactory.createRegular();
		const other = await UserFactory.create();
		const otherTeam = await TeamFactory.create({ memberUserIds: [other.id] });

		await saveScheduleVisibility(
			{
				sharedWith: [String(otherTeam.id)],
			},
			{ user: "regular" },
		);

		expect(await visibilityOf(user.id)).toEqual({
			friends: false,
			teamIds: [],
		});
	});
});
