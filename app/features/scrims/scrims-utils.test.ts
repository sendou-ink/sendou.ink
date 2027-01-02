import { afterEach, describe, expect, test } from "vitest";
import { instantToDate, isAfter } from "~/utils/dates";
import {
	formatFlexTimeDisplay,
	generateTimeOptions,
	parseLutiDivFromName,
	parseLutiSeasonFromName,
	postSpan,
	relistedTimes,
	requestStarts,
} from "./scrims-utils";

describe("parseLutiDivFromName", () => {
	test.each([
		["LUTI: Season 15 - Division 2", "2"],
		["LUTI Season 15 Division X", "X"],
		// a two-digit division must not be read as its leading single digit
		["LUTI Season 15 Div 10", "10"],
		["Leagues Under The Ink Season 15", null],
		["LUTI Division 12", null],
	])("parses %s as %s", (name, expected) => {
		expect(parseLutiDivFromName(name)).toBe(expected);
	});
});

describe("parseLutiSeasonFromName", () => {
	test.each([
		["LUTI: Season 15 - Division 2", 15],
		["LUTI Season 17", 17],
		["LUTI season 9 Div X", 9],
		["LUTI Division 2", null],
		["Seasonal Cup 3", null],
	])("parses %s as %s", (name, expected) => {
		expect(parseLutiSeasonFromName(name)).toBe(expected);
	});
});

describe("generateTimeOptions", () => {
	test("includes both start and end times", () => {
		const start = Temporal.Instant.from("2025-01-15T14:15:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:45:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(start);
		expect(result).toContainEqual(end);
	});

	test("includes all :00 and :30 times in range", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:00:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:00:00Z"),
		);
	});

	test("clears seconds and milliseconds from all times", () => {
		const start = Temporal.Instant.from("2025-01-15T14:15:23.456Z");
		const end = Temporal.Instant.from("2025-01-15T15:45:59.999Z");

		const result = generateTimeOptions(start, end);

		for (const time of result) {
			const date = instantToDate(time);
			expect(date.getSeconds()).toBe(0);
			expect(date.getMilliseconds()).toBe(0);
		}
	});

	test("returns sorted timestamps", () => {
		const start = Temporal.Instant.from("2025-01-15T14:15:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:45:00Z");

		const result = generateTimeOptions(start, end);

		for (let i = 1; i < result.length; i++) {
			expect(isAfter(result[i], result[i - 1])).toBe(true);
		}
	});

	test("handles start time between :00 and :30", () => {
		const start = Temporal.Instant.from("2025-01-15T14:10:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:00:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:10:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:00:00Z"),
		);
	});

	test("handles start time between :30 and :00", () => {
		const start = Temporal.Instant.from("2025-01-15T14:45:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:00:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:45:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:00:00Z"),
		);
	});

	test("handles range less than 30 minutes", () => {
		const start = Temporal.Instant.from("2025-01-15T14:15:00Z");
		const end = Temporal.Instant.from("2025-01-15T14:25:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toEqual([
			Temporal.Instant.from("2025-01-15T14:15:00Z"),
			Temporal.Instant.from("2025-01-15T14:25:00Z"),
		]);
	});

	test("handles exact hour boundaries", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T17:00:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T17:00:00Z"),
		);
	});

	test("handles exact half-hour boundaries", () => {
		const start = Temporal.Instant.from("2025-01-15T14:30:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:30:00Z");

		const result = generateTimeOptions(start, end);

		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T14:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T15:30:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:00:00Z"),
		);
		expect(result).toContainEqual(
			Temporal.Instant.from("2025-01-15T16:30:00Z"),
		);
	});

	test("does not include duplicate times", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:00:00Z");

		const result = generateTimeOptions(start, end);

		const uniqueValues = new Set(result.map(String));
		expect(result.length).toBe(uniqueValues.size);
	});

	test("handles maximum 3-hour range", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T17:00:00Z");

		const result = generateTimeOptions(start, end);

		expect(result.length).toBe(7);
	});

	describe("across timezones", () => {
		// deleting TZ again leaves Node on UTC instead of the system zone on Windows
		const originalTimezone =
			process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

		afterEach(() => {
			process.env.TZ = originalTimezone;
		});

		// the request dialog generates the options in the browser, the mutation re-generates them on the server to validate the pick
		test("offers the same start times in a browser at a :45 UTC offset as the server accepts", () => {
			const start = Temporal.Instant.from("2026-10-30T19:00:00Z");
			const end = Temporal.Instant.from("2026-10-30T20:00:00Z");

			process.env.TZ = "Asia/Kathmandu";
			const offeredInBrowser = generateTimeOptions(start, end);

			process.env.TZ = "UTC";
			const acceptedOnServer = generateTimeOptions(start, end);

			expect(offeredInBrowser.map(String)).toEqual(
				acceptedOnServer.map(String),
			);
		});
	});
});

describe("formatFlexTimeDisplay", () => {
	test("returns null when totalMinutes is 0", () => {
		const timestamp = Temporal.Instant.from("2025-01-15T14:00:00Z");

		const result = formatFlexTimeDisplay(timestamp, timestamp);

		expect(result).toBeNull();
	});

	test("returns null when endTimestamp is before startTimestamp", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T13:00:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBeNull();
	});

	test("returns formatted minutes when only minutes (no hours)", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T14:45:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+45m");
	});

	test("returns formatted hours when exactly on the hour", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T16:00:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+2h");
	});

	test("returns formatted hours and minutes when both present", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:30:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+1h 30m");
	});

	test("handles 1 minute difference", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T14:01:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+1m");
	});

	test("handles 1 hour difference", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:00:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+1h");
	});

	test("handles multiple hours and minutes", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T17:25:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+3h 25m");
	});

	test("handles 59 minutes", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T14:59:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+59m");
	});

	test("handles exactly 60 minutes as 1 hour", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:00:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+1h");
	});

	test("handles 61 minutes as 1 hour 1 minute", () => {
		const start = Temporal.Instant.from("2025-01-15T14:00:00Z");
		const end = Temporal.Instant.from("2025-01-15T15:01:00Z");

		const result = formatFlexTimeDisplay(start, end);

		expect(result).toBe("+1h 1m");
	});
});

describe("requestStarts", () => {
	const at = (time: string) => Temporal.Instant.from(`2025-01-15T${time}:00Z`);
	const post = { startsAt: at("19:00"), rangeEndsAt: at("20:30") };

	test("offers every half hour of the post's flexibility", () => {
		expect(requestStarts({ post, now: at("12:00") })).toEqual([
			at("19:00"),
			at("19:30"),
			at("20:00"),
			at("20:30"),
		]);
	});

	test("drops the starts already gone by", () => {
		expect(requestStarts({ post, now: at("19:45") })).toEqual([
			at("20:00"),
			at("20:30"),
		]);
	});

	test("offers now for a post with no flexibility", () => {
		expect(
			requestStarts({
				post: { startsAt: at("18:00"), rangeEndsAt: null },
				now: at("19:00"),
			}),
		).toEqual([at("19:00")]);
	});

	test("keeps offering every start once the whole flexibility has passed", () => {
		expect(requestStarts({ post, now: at("21:00") })).toEqual([
			at("19:00"),
			at("19:30"),
			at("20:00"),
			at("20:30"),
		]);
	});
});

describe("relistedTimes", () => {
	const at = (time: string) => Temporal.Instant.from(`2025-01-15T${time}Z`);

	test.each([
		{
			why: "keeps a post that hasn't started",
			post: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
			now: at("12:00"),
			expected: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
		},
		{
			why: "keeps a post with no flexibility that hasn't started",
			post: { startsAt: at("19:00"), rangeEndsAt: null },
			now: at("12:00"),
			expected: { startsAt: at("19:00"), rangeEndsAt: null },
		},
		{
			why: "cuts an opened flexible post to the next half hour",
			post: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
			now: at("19:45"),
			expected: { startsAt: at("20:00"), rangeEndsAt: at("20:30") },
		},
		{
			why: "drops the flexibility when only the last start is left",
			post: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
			now: at("20:15"),
			expected: { startsAt: at("20:30"), rangeEndsAt: null },
		},
		{
			why: "returns null for a flexible post past its last start",
			post: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
			now: at("20:45"),
			expected: null,
		},
		{
			why: "returns null for a started post with no flexibility",
			post: { startsAt: at("19:00"), rangeEndsAt: null },
			now: at("19:15"),
			expected: null,
		},
	])("$why", ({ post, now, expected }) => {
		expect(relistedTimes({ post, now })).toEqual(expected);
	});
});

describe("postSpan", () => {
	const at = (time: string) => Temporal.Instant.from(`2025-01-15T${time}:00Z`);

	test("reaches from the earliest start to the end of a scrim from the latest", () => {
		expect(
			postSpan({
				post: { startsAt: at("19:00"), rangeEndsAt: at("20:30") },
				now: at("12:00"),
			}),
		).toEqual({ startsAt: at("19:00"), endsAt: at("22:00") });
	});
});
