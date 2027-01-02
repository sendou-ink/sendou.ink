import { describe, expect, test } from "vitest";
import * as OrganizationBan from "./OrganizationBan";

describe("OrganizationBan.isActive", () => {
	const now = Temporal.Instant.from("2026-06-15T12:00:00Z");

	test.each([
		{ why: "no expiry", expiresAt: null, expected: true },
		{
			why: "expires in the future",
			expiresAt: Temporal.Instant.from("2026-06-16T12:00:00Z"),
			expected: true,
		},
		{
			why: "expired in the past",
			expiresAt: Temporal.Instant.from("2026-06-14T12:00:00Z"),
			expected: false,
		},
		{
			why: "expires right now",
			expiresAt: now,
			expected: false,
		},
	])("$why", ({ expiresAt, expected }) => {
		expect(OrganizationBan.isActive({ expiresAt }, now)).toBe(expected);
	});
});
