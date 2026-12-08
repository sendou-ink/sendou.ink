import { afterEach, describe, expect, test, vi } from "vitest";
import * as TimezoneDistance from "./TimezoneDistance";

afterEach(() => {
	vi.useRealTimers();
});

describe("TimezoneDistance.hourDifference", () => {
	// Pacific/Kiritimati is UTC+14 and Pacific/Honolulu is UTC-10, neither
	// observes DST -> their local clocks show the exact same time year round
	test("timezones with identical local clock time across the date line have zero difference", () => {
		expect(
			TimezoneDistance.hourDifference("Pacific/Kiritimati", "Pacific/Honolulu"),
		).toBe(0);
	});

	// Asia/Tokyo (UTC+9) and Pacific/Honolulu (UTC-10) are 19 hours apart on
	// paper but their local clocks only differ by 5 hours
	test("difference is never more than 12 hours in either direction", () => {
		expect(
			Math.abs(
				TimezoneDistance.hourDifference("Asia/Tokyo", "Pacific/Honolulu"),
			),
		).toBeLessThanOrEqual(12);
	});

	test("is positive when the other timezone's clock is ahead", () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));

		expect(TimezoneDistance.hourDifference("Europe/London", "Asia/Tokyo")).toBe(
			9,
		);
		expect(TimezoneDistance.hourDifference("Asia/Tokyo", "Europe/London")).toBe(
			-9,
		);
	});

	// Australia/Adelaide (UTC+9:30) moves its clocks forward at 02:00 local time,
	// which is 16:30 UTC, i.e. in the middle of a UTC hour
	test("picks up a DST change that happens on a half hour in UTC", () => {
		vi.useFakeTimers({ toFake: ["Date"] });

		vi.setSystemTime(new Date("2025-10-04T16:10:00Z"));
		expect(
			Math.abs(TimezoneDistance.hourDifference("Australia/Adelaide", "UTC")),
		).toBe(9.5);

		vi.setSystemTime(new Date("2025-10-04T16:45:00Z"));
		expect(
			Math.abs(TimezoneDistance.hourDifference("Australia/Adelaide", "UTC")),
		).toBe(10.5);
	});
});

describe("TimezoneDistance.timezonesWithin", () => {
	test("includes a timezone across the date line when local clock times match", () => {
		expect(TimezoneDistance.timezonesWithin("Pacific/Honolulu", 0)).toContain(
			"Pacific/Kiritimati",
		);
	});

	test("leaves out timezones further away than the limit", () => {
		const timezones = TimezoneDistance.timezonesWithin("Europe/Helsinki", 1);

		expect(timezones).toContain("Europe/Berlin");
		expect(timezones).not.toContain("Asia/Tokyo");
		expect(timezones).not.toContain("America/New_York");
	});

	test("keeps a timezone half an hour away within a one hour filter right after its DST change", () => {
		vi.useFakeTimers({ toFake: ["Date"] });

		vi.setSystemTime(new Date("2026-10-03T16:10:00Z"));
		TimezoneDistance.timezonesWithin("Australia/Melbourne", 1);

		// Adelaide 03:15, Melbourne 03:45
		vi.setSystemTime(new Date("2026-10-03T16:45:00Z"));
		expect(
			TimezoneDistance.timezonesWithin("Australia/Melbourne", 1),
		).toContain("Australia/Adelaide");
	});
});

describe("TimezoneDistance.closeness", () => {
	test.each([
		{ hours: 0, expected: "NEAR" },
		{ hours: -3, expected: "NEAR" },
		{ hours: 3.5, expected: "MIDDLE" },
		{ hours: -6, expected: "MIDDLE" },
		{ hours: 6.5, expected: "FAR" },
		{ hours: -12, expected: "FAR" },
	] as const)("$hours hours is $expected", ({ hours, expected }) => {
		expect(TimezoneDistance.closeness(hours)).toBe(expected);
	});
});
