import { describe, expect, test } from "vitest";
import { minutesToMilliseconds } from "~/utils/dates";
import * as StartsIn from "./StartsIn";

const NOW = Temporal.Instant.from("2026-11-14T12:00:00Z").epochMilliseconds;

describe("StartsIn.minutesFromNow", () => {
	test.each([
		{ why: "due now", earliest: 0, latest: 0, expected: { min: 0, max: 0 } },
		{
			why: "rounded to multiples of 5",
			earliest: 22,
			latest: 37,
			expected: { min: 20, max: 40 },
		},
		{
			why: "past times count as now",
			earliest: -10,
			latest: 3,
			expected: { min: 0, max: 5 },
		},
		{
			why: "less than a minute out counts as now",
			earliest: 0.5,
			latest: 0.9,
			expected: { min: 0, max: 0 },
		},
		{ why: "too far out", earliest: 60, latest: 200, expected: null },
	])("$why", ({ earliest, latest, expected }) => {
		expect(
			StartsIn.minutesFromNow(
				{
					earliest: NOW + minutesToMilliseconds(earliest),
					latest: NOW + minutesToMilliseconds(latest),
				},
				NOW,
			),
		).toEqual(expected);
	});
});
