import { describe, expect, test } from "vitest";
import { formatDuration, formatMinutesSeconds } from "./duration";

describe("formatDuration", () => {
	test.each([
		{ why: "zero", seconds: 0, expected: "0:00" },
		{ why: "under a minute", seconds: 5, expected: "0:05" },
		{ why: "under an hour", seconds: 754, expected: "12:34" },
		{ why: "just under an hour", seconds: 3599, expected: "59:59" },
		{ why: "exactly an hour", seconds: 3600, expected: "1:00:00" },
		{ why: "over an hour", seconds: 3661, expected: "1:01:01" },
		{ why: "two digit hours", seconds: 36130, expected: "10:02:10" },
		{ why: "a fraction", seconds: 65.9, expected: "1:05" },
		{ why: "a negative", seconds: -5, expected: "0:00" },
	])("formats $why", ({ seconds, expected }) => {
		expect(formatDuration(seconds)).toBe(expected);
	});
});

describe("formatMinutesSeconds", () => {
	test.each([
		{ why: "zero", seconds: 0, expected: "0:00" },
		{ why: "under a minute", seconds: 5, expected: "0:05" },
		{ why: "a match timer", seconds: 215, expected: "3:35" },
		{ why: "over an hour", seconds: 3725, expected: "62:05" },
		{ why: "a fraction", seconds: 65.9, expected: "1:05" },
		{ why: "a negative", seconds: -5, expected: "0:00" },
	])("formats $why", ({ seconds, expected }) => {
		expect(formatMinutesSeconds(seconds)).toBe(expected);
	});
});
