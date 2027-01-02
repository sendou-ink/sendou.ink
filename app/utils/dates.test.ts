import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi,
} from "vitest";
import { instantToSeconds } from "~/db/database-time";
import {
	calendarDaysFrom,
	dateToYYYYMMDDInTimeZone,
	formatDistanceToNow,
	localTimeZone,
	nextFullHour,
	utcOffsetPeriods,
	weekNumberToDate,
	weekNumberToDateRange,
	zonesReadSameClock,
} from "./dates";

describe("weekNumberToDate", () => {
	// the bug only manifests west of UTC
	const originalTimezone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = "America/Los_Angeles";
	});
	afterAll(() => {
		if (originalTimezone === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = originalTimezone;
		}
	});

	test("returns the Monday of the ISO week regardless of server timezone", () => {
		// ISO week 1 of 2024 starts on Monday 2024-01-01
		const start = weekNumberToDate({ week: 1, year: 2024 });

		expect(start.toISOString().slice(0, 10)).toBe("2024-01-01");
	});
});

describe("weekNumberToDateRange", () => {
	// a timezone west of UTC observing DST
	const originalTimezone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = "America/New_York";
	});
	afterAll(() => {
		if (originalTimezone === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = originalTimezone;
		}
	});

	const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

	test("spans exactly seven days even when the week contains a DST transition", () => {
		// US spring-forward Sunday 2025-03-09 falls inside ISO week 10 (Mon 03-03 .. Mon 03-10)
		const { startTime, endTime } = weekNumberToDateRange({
			week: 10,
			year: 2025,
		});

		expect(endTime.getTime() - startTime.getTime()).toBe(SEVEN_DAYS_MS);
	});

	test("spans exactly seven days for an ordinary week", () => {
		const { startTime, endTime } = weekNumberToDateRange({
			week: 20,
			year: 2025,
		});

		expect(endTime.getTime() - startTime.getTime()).toBe(SEVEN_DAYS_MS);
	});
});

describe("formatDistanceToNow", () => {
	const NOW = Temporal.Instant.from("2027-01-01T12:00:00Z");

	beforeEach(() => {
		vi.useFakeTimers({ now: NOW.epochMilliseconds });
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		{ fromNow: { seconds: -29 }, withSuffix: "now", without: "1 minute" },
		{
			fromNow: { seconds: -31 },
			withSuffix: "1 minute ago",
			without: "1 minute",
		},
		{
			fromNow: { minutes: 59 },
			withSuffix: "in 59 minutes",
			without: "59 minutes",
		},
		{
			fromNow: { minutes: -89 },
			withSuffix: "1 hour ago",
			without: "1 hour",
		},
		{ fromNow: { minutes: 90 }, withSuffix: "in 2 hours", without: "2 hours" },
		{ fromNow: { hours: -24 }, withSuffix: "1 day ago", without: "1 day" },
		{
			fromNow: { hours: -29 * 24 },
			withSuffix: "29 days ago",
			without: "29 days",
		},
		{
			fromNow: { hours: -30 * 24 },
			withSuffix: "1 month ago",
			without: "1 month",
		},
		{
			fromNow: { hours: 340 * 24 },
			withSuffix: "in 11 months",
			without: "11 months",
		},
		{
			fromNow: { hours: -360 * 24 },
			withSuffix: "1 year ago",
			without: "1 year",
		},
	])("$fromNow from now", ({ fromNow, withSuffix, without }) => {
		const time = NOW.add(fromNow);

		expect(formatDistanceToNow(time, { language: "en", addSuffix: true })).toBe(
			withSuffix,
		);
		expect(formatDistanceToNow(time, { language: "en" })).toBe(without);
	});

	test.each([
		["an Instant", NOW.subtract({ hours: 2 })],
		["a Date", new Date(NOW.subtract({ hours: 2 }).epochMilliseconds)],
		["a database timestamp", NOW.epochMilliseconds / 1000 - 2 * 60 * 60],
	])("takes %s", (_type, time) => {
		expect(formatDistanceToNow(time, { language: "de", addSuffix: true })).toBe(
			"vor 2 Stunden",
		);
	});
});

describe("nextFullHour", () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		{ now: "2027-01-01T12:00:00Z", expected: "2027-01-01T12:00:00Z" },
		{ now: "2027-01-01T12:00:01Z", expected: "2027-01-01T13:00:00Z" },
		{ now: "2027-01-01T23:59:59Z", expected: "2027-01-02T00:00:00Z" },
	])("$now -> $expected", ({ now, expected }) => {
		vi.useFakeTimers({ now: new Date(now) });

		expect(nextFullHour().toString()).toBe(expected);
	});
});

describe("zonesReadSameClock", () => {
	const FROM = new Date("2026-11-19T12:00:00.000Z");

	test.each([
		{
			why: "the same zone",
			a: "Europe/Helsinki",
			b: "Europe/Helsinki",
			expected: true,
		},
		{ why: "aliases", a: "Asia/Calcutta", b: "Asia/Kolkata", expected: true },
		{
			why: "neighbours",
			a: "Europe/Berlin",
			b: "Europe/Stockholm",
			expected: true,
		},
		{
			why: "zones apart only in summer",
			a: "Europe/London",
			b: "Africa/Abidjan",
			expected: false,
		},
		{
			why: "zones hours apart",
			a: "Europe/Helsinki",
			b: "America/Chicago",
			expected: false,
		},
	])("$why: $expected", ({ a, b, expected }) => {
		expect(zonesReadSameClock(a, b, FROM)).toBe(expected);
	});
});

describe("dateToYYYYMMDDInTimeZone", () => {
	const SUNDAY_EVENING_IN_LOS_ANGELES = new Date("2026-11-02T05:21:00.000Z");

	test.each([
		{ timeZone: "UTC", expected: "2026-11-02" },
		{ timeZone: "America/Los_Angeles", expected: "2026-11-01" },
		{ timeZone: "Asia/Tokyo", expected: "2026-11-02" },
	])("$timeZone", ({ timeZone, expected }) => {
		expect(
			dateToYYYYMMDDInTimeZone(SUNDAY_EVENING_IN_LOS_ANGELES, timeZone),
		).toBe(expected);
	});
});

describe("calendarDaysFrom", () => {
	test.each([
		{
			$why: "the same day",
			from: "2024-06-01T06:00:00Z",
			date: "2024-06-01T18:00:00Z",
			expected: 0,
		},
		{
			$why: "minutes later on the next day",
			from: "2024-06-01T20:55:00Z",
			date: "2024-06-01T21:05:00Z",
			expected: 1,
		},
		{
			$why: "almost two days later on the next day",
			from: "2024-05-31T21:05:00Z",
			date: "2024-06-02T20:55:00Z",
			expected: 1,
		},
		{
			$why: "the day before",
			from: "2024-06-01T06:00:00Z",
			date: "2024-05-31T06:00:00Z",
			expected: -1,
		},
		{
			$why: "the day after a 23 hour one",
			from: "2024-03-30T22:05:00Z",
			date: "2024-03-31T21:05:00Z",
			expected: 1,
		},
		{
			$why: "the end of a 25 hour day",
			from: "2024-10-26T21:05:00Z",
			date: "2024-10-27T21:55:00Z",
			expected: 0,
		},
		{
			$why: "the first day of the next year",
			from: "2024-12-31T12:00:00Z",
			date: "2025-01-01T12:00:00Z",
			expected: 1,
		},
	])("counts $why in Helsinki", ({ from, date, expected }) => {
		expect(
			calendarDaysFrom(new Date(from), new Date(date), "Europe/Helsinki"),
		).toBe(expected);
	});

	test("counts the days of the given zone", () => {
		const from = new Date("2024-06-01T20:55:00Z");
		const date = new Date("2024-06-01T21:05:00Z");

		expect(calendarDaysFrom(from, date, "America/New_York")).toBe(0);
	});
});

describe("localTimeZone", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	test.each([
		{
			$why: "the reported zone",
			reported: "Asia/Kathmandu",
			expected: "Asia/Kathmandu",
		},
		{
			$why: "UTC when the system's zone is unknown",
			reported: "Etc/Unknown",
			expected: "UTC",
		},
	])("gives $why", ({ reported, expected }) => {
		vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue(reported);

		expect(localTimeZone()).toBe(expected);
	});
});

describe("utcOffsetPeriods", () => {
	const range = {
		starts: Temporal.Instant.from("2026-10-15T00:00:00.000Z"),
		ends: Temporal.Instant.from("2026-11-15T00:00:00.000Z"),
	};

	test.each([
		{
			why: "one period for a zone without daylight saving time",
			timeZone: "Asia/Tokyo",
			expected: [{ startsAt: range.starts, offsetHours: 9 }],
		},
		{
			why: "a new period from the daylight saving time change",
			timeZone: "America/Los_Angeles",
			expected: [
				{ startsAt: range.starts, offsetHours: -7 },
				{
					startsAt: Temporal.Instant.from("2026-11-01T09:00:00.000Z"),
					offsetHours: -8,
				},
			],
		},
	])("$why", ({ timeZone, expected }) => {
		expect(utcOffsetPeriods(timeZone, range)).toEqual(
			expected.map(({ startsAt, offsetHours }) => ({
				startsAt: instantToSeconds(startsAt),
				offsetSeconds: offsetHours * 60 * 60,
			})),
		);
	});
});
