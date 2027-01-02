import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
	isVotingActive,
	lastCompletedVotingMonth,
	nextNonCompletedVoting,
	votingMonthColumns,
	votingMonthOf,
} from "./voting-time";

// season 13 ends on 2026-11-22 and season 14 on 2027-02-21
const NOVEMBER_ENDS_AT = "2026-11-15T18:00:00Z";
const FEBRUARY_STARTS_AT = "2027-02-12T18:00:00Z";
const FEBRUARY_ENDS_AT = "2027-02-14T18:00:00Z";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
	vi.useRealTimers();
});

describe("nextNonCompletedVoting", () => {
	test.each([
		{ why: "between votings", now: "2026-12-31T23:59:59Z" },
		{ why: "as the previous one ends", now: NOVEMBER_ENDS_AT },
		{ why: "during it", now: "2027-02-13T00:00:00Z" },
	])("is the weekend before the season's last ($why)", ({ now }) => {
		vi.setSystemTime(now);

		expect(nextNonCompletedVoting()).toEqual({
			startsAt: Temporal.Instant.from(FEBRUARY_STARTS_AT),
			endsAt: Temporal.Instant.from(FEBRUARY_ENDS_AT),
		});
	});
});

describe("lastCompletedVotingMonth", () => {
	test.each([
		{ why: "over the new year", now: "2027-01-01T00:00:00Z", month: "2026-11" },
		{ why: "during the next", now: "2027-02-13T00:00:00Z", month: "2026-11" },
		{ why: "once it ended", now: "2027-02-14T18:00:01Z", month: "2027-02" },
	])("$why", ({ now, month }) => {
		vi.setSystemTime(now);

		expect(lastCompletedVotingMonth().toString()).toBe(month);
	});
});

describe("isVotingActive", () => {
	test.each([
		{ why: "as it starts", now: FEBRUARY_STARTS_AT, expected: false },
		{ why: "a second in", now: "2027-02-12T18:00:01Z", expected: true },
		{ why: "a second left", now: "2027-02-14T17:59:59Z", expected: true },
		{ why: "as it ends", now: FEBRUARY_ENDS_AT, expected: false },
	])("$why", ({ now, expected }) => {
		vi.setSystemTime(now);

		expect(isVotingActive()).toBe(expected);
	});
});

describe("votingMonthColumns", () => {
	test("counts the months from 0", () => {
		vi.setSystemTime("2026-12-31T23:59:59Z");

		expect(
			votingMonthColumns(votingMonthOf(nextNonCompletedVoting()!)),
		).toEqual({ month: 1, year: 2027 });
	});
});
