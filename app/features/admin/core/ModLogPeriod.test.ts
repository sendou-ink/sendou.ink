import { describe, expect, test } from "vitest";
import * as ModLogPeriod from "./ModLogPeriod";

const NOW = Temporal.Instant.from("2026-12-13T12:00:00Z");

describe("ModLogPeriod.range", () => {
	test("covers the last 30 days without a month", () => {
		expect(
			ModLogPeriod.range({ month: null, now: NOW, timezone: "UTC" }),
		).toEqual({
			start: Temporal.Instant.from("2026-11-13T12:00:00Z"),
			end: null,
		});
	});

	test.each([
		{
			why: "UTC",
			month: "2026-02",
			timezone: "UTC",
			start: "2026-02-01T00:00:00Z",
			end: "2026-03-01T00:00:00Z",
		},
		{
			why: "the viewer's time zone",
			month: "2026-02",
			timezone: "Europe/Helsinki",
			start: "2026-01-31T22:00:00Z",
			end: "2026-02-28T22:00:00Z",
		},
		{
			why: "December rolling over to January",
			month: "2025-12",
			timezone: "UTC",
			start: "2025-12-01T00:00:00Z",
			end: "2026-01-01T00:00:00Z",
		},
	])("covers a whole month in $why", ({ month, timezone, start, end }) => {
		expect(ModLogPeriod.range({ month, now: NOW, timezone })).toEqual({
			start: Temporal.Instant.from(start),
			end: Temporal.Instant.from(end),
		});
	});
});

describe("ModLogPeriod.months", () => {
	test("lists months back to the earliest entry, newest first", () => {
		expect(
			ModLogPeriod.months({
				earliest: Temporal.Instant.from("2025-10-20T00:00:00Z"),
				now: NOW,
				timezone: "UTC",
			}),
		).toEqual([
			"2026-12",
			"2026-11",
			"2026-10",
			"2026-09",
			"2026-08",
			"2026-07",
			"2026-06",
			"2026-05",
			"2026-04",
			"2026-03",
			"2026-02",
			"2026-01",
			"2025-12",
			"2025-11",
			"2025-10",
		]);
	});

	test("lists just the current month without entries", () => {
		expect(
			ModLogPeriod.months({ earliest: null, now: NOW, timezone: "UTC" }),
		).toEqual(["2026-12"]);
	});

	test("goes by the viewer's time zone", () => {
		expect(
			ModLogPeriod.months({
				earliest: Temporal.Instant.from("2026-11-30T23:00:00Z"),
				now: Temporal.Instant.from("2026-12-31T23:00:00Z"),
				timezone: "Europe/Helsinki",
			}),
		).toEqual(["2027-01", "2026-12"]);
	});
});
