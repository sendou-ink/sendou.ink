import { describe, expect, test } from "vitest";
import * as BanStatus from "./BanStatus";

const NOW = Temporal.Instant.from("2025-01-01T12:00:00Z");
const NONE: BanStatus.Ban = { isBannedPermanently: 0, bannedUntil: null };
const PERMANENT: BanStatus.Ban = { isBannedPermanently: 1, bannedUntil: null };
const until = (bannedUntil: Temporal.Instant): BanStatus.Ban => ({
	isBannedPermanently: 0,
	bannedUntil,
});

describe("BanStatus.isActive", () => {
	test.each([
		{ why: "undefined", ban: undefined, expected: false },
		{ why: "no ban", ban: NONE, expected: false },
		{ why: "a ban without an end", ban: PERMANENT, expected: true },
		{
			why: "ends in a second",
			ban: until(NOW.add({ seconds: 1 })),
			expected: true,
		},
		{ why: "ends exactly now", ban: until(NOW), expected: false },
		{
			why: "ended a second ago",
			ban: until(NOW.subtract({ seconds: 1 })),
			expected: false,
		},
	])("$why", ({ ban, expected }) => {
		expect(BanStatus.isActive(ban, NOW)).toBe(expected);
	});
});

describe("BanStatus.sourceLogOf", () => {
	const log = (ban: BanStatus.Ban) => ({ ...ban, bannedByUserId: 1 });

	test.each([
		{
			why: "the log set the current ban",
			ban: PERMANENT,
			latestLog: log(PERMANENT),
			isSource: true,
		},
		{
			why: "the log set the current timed ban",
			ban: until(NOW),
			latestLog: log(until(Temporal.Instant.from(NOW.toString()))),
			isSource: true,
		},
		{ why: "no ban", ban: NONE, latestLog: log(NONE), isSource: false },
		{ why: "no log", ban: PERMANENT, latestLog: null, isSource: false },
		{
			why: "an automatic ban after a logged unban",
			ban: PERMANENT,
			latestLog: log(NONE),
			isSource: false,
		},
		{
			why: "an automatic ban after a logged timed ban",
			ban: PERMANENT,
			latestLog: log(until(NOW)),
			isSource: false,
		},
		{
			why: "the log set an earlier timed ban",
			ban: until(NOW),
			latestLog: log(until(NOW.subtract({ hours: 1 }))),
			isSource: false,
		},
	])("$why", ({ ban, latestLog, isSource }) => {
		expect(BanStatus.sourceLogOf(ban, latestLog)).toBe(
			isSource ? latestLog : null,
		);
	});
});
