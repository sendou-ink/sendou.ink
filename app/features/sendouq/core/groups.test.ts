import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { timeAgo } from "~/utils/dates";
import { groupExpiryStatus } from "./groups";

describe("groupExpiryStatus", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["Date"] });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test.each([
		{ why: "20 minutes idle", idleSeconds: 20 * 60, expected: null },
		{
			why: "just over 20 minutes idle",
			idleSeconds: 20 * 60 + 1,
			expected: "EXPIRING_SOON",
		},
		{ why: "30 minutes idle", idleSeconds: 30 * 60, expected: "EXPIRING_SOON" },
		{
			why: "just over 30 minutes idle",
			idleSeconds: 30 * 60 + 1,
			expected: "EXPIRED",
		},
	])("$why -> $expected", ({ idleSeconds, expected }) => {
		expect(groupExpiryStatus(timeAgo({ seconds: idleSeconds }))).toBe(expected);
	});
});
