import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
	calendarDaysFrom,
	dateToYYYYMMDDInTimeZone,
	instantToWallClock,
	utcOffsetPeriods,
	wallClockToInstant,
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

describe("wallClockToInstant", () => {
	// the browser's zone, it changes its clocks on different days than the venue
	const originalTimezone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = "Europe/Helsinki";
	});
	afterAll(() => {
		if (originalTimezone === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = originalTimezone;
		}
	});

	test.each([
		{
			why: "before US DST starts",
			day: [2026, 2, 7],
			expected: "2026-03-07T16:00:00.000Z",
		},
		{
			why: "after US DST starts",
			day: [2026, 2, 9],
			expected: "2026-03-09T15:00:00.000Z",
		},
		{
			why: "before EU DST ends",
			day: [2026, 9, 24],
			expected: "2026-10-24T15:00:00.000Z",
		},
		{
			why: "after EU DST ends, US not yet",
			day: [2026, 9, 26],
			expected: "2026-10-26T15:00:00.000Z",
		},
		{
			why: "after US DST ends",
			day: [2026, 10, 2],
			expected: "2026-11-02T16:00:00.000Z",
		},
	])("10:00 in Chicago $why", ({ day, expected }) => {
		const [year, month, date] = day as [number, number, number];
		const wallClock = new Date(Date.UTC(year, month, date, 10, 0));

		expect(wallClockToInstant(wallClock, "America/Chicago").toISOString()).toBe(
			expected,
		);
	});

	test("keeps a venue time the local zone skips (its spring-forward hour)", () => {
		const wallClock = new Date(Date.UTC(2026, 2, 29, 3, 30));

		expect(wallClockToInstant(wallClock, "America/Chicago").toISOString()).toBe(
			"2026-03-29T08:30:00.000Z",
		);
	});
});

describe("instantToWallClock", () => {
	const originalTimezone = process.env.TZ;
	beforeAll(() => {
		process.env.TZ = "Europe/Helsinki";
	});
	afterAll(() => {
		if (originalTimezone === undefined) {
			delete process.env.TZ;
		} else {
			process.env.TZ = originalTimezone;
		}
	});

	test.each([
		{ why: "in CST", instant: "2026-03-07T16:00:00.000Z", date: 7 },
		{ why: "in CDT", instant: "2026-03-09T15:00:00.000Z", date: 9 },
		{
			why: "after EU DST ends, US not yet",
			instant: "2026-10-26T15:00:00.000Z",
			date: 26,
		},
	])("reads the venue clock $why", ({ instant, date }) => {
		const wallClock = instantToWallClock(new Date(instant), "America/Chicago");

		expect(wallClock.getUTCDate()).toBe(date);
		expect(wallClock.getUTCHours()).toBe(10);
		expect(wallClock.getUTCMinutes()).toBe(0);
	});

	test("reads a venue time the local zone skips (its spring-forward hour)", () => {
		const wallClock = instantToWallClock(
			new Date("2026-03-29T08:30:00.000Z"),
			"America/Chicago",
		);

		expect(wallClock.toISOString()).toBe("2026-03-29T03:30:00.000Z");
	});

	test.each([
		{ why: "Chicago", timeZone: "America/Chicago" },
		{ why: "Tokyo (crosses the date line)", timeZone: "Asia/Tokyo" },
		{ why: "Kathmandu (45 min offset)", timeZone: "Asia/Kathmandu" },
	])("round trips with wallClockToInstant in $why", ({ timeZone }) => {
		const wallClock = new Date(Date.UTC(2026, 10, 1, 23, 45));

		expect(
			instantToWallClock(wallClockToInstant(wallClock, timeZone), timeZone),
		).toEqual(wallClock);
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

describe("utcOffsetPeriods", () => {
	const range = {
		starts: new Date("2026-10-15T00:00:00.000Z"),
		ends: new Date("2026-11-15T00:00:00.000Z"),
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
				{ startsAt: new Date("2026-11-01T09:00:00.000Z"), offsetHours: -8 },
			],
		},
	])("$why", ({ timeZone, expected }) => {
		expect(utcOffsetPeriods(timeZone, range)).toEqual(
			expected.map(({ startsAt, offsetHours }) => ({
				startsAt: startsAt.getTime() / 1000,
				offsetSeconds: offsetHours * 60 * 60,
			})),
		);
	});
});
