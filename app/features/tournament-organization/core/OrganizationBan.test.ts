import { describe, expect, test } from "vitest";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import * as OrganizationBan from "./OrganizationBan";

describe("OrganizationBan.isActive", () => {
	const now = new Date("2026-06-15T12:00:00Z");

	test.each([
		{ why: "no expiry", expiresAt: null, expected: true },
		{
			why: "expires in the future",
			expiresAt: dateToDatabaseTimestamp(new Date("2026-06-16T12:00:00Z")),
			expected: true,
		},
		{
			why: "expired in the past",
			expiresAt: dateToDatabaseTimestamp(new Date("2026-06-14T12:00:00Z")),
			expected: false,
		},
		{
			why: "expires right now",
			expiresAt: dateToDatabaseTimestamp(now),
			expected: false,
		},
	])("$why", ({ expiresAt, expected }) => {
		expect(OrganizationBan.isActive({ expiresAt }, now)).toBe(expected);
	});
});
