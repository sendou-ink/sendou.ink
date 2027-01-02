import { describe, expect, test } from "vitest";
import { resolveActiveTab } from "./settings-tabs";

describe("resolveActiveTab", () => {
	test.each([
		{
			why: "no tab picked",
			tab: null,
			isLoggedIn: true,
			expected: "profile",
		},
		{
			why: "no tab picked, logged out",
			tab: null,
			isLoggedIn: false,
			expected: "theme",
		},
		{
			why: "picked tab",
			tab: "widgets",
			isLoggedIn: true,
			expected: "widgets",
		},
		{
			why: "picked tab shown to everyone, logged out",
			tab: "locale",
			isLoggedIn: false,
			expected: "locale",
		},
		{
			why: "picked tab only for logged in users, logged out",
			tab: "profile",
			isLoggedIn: false,
			expected: "theme",
		},
	] as const)("$why", ({ tab, isLoggedIn, expected }) => {
		expect(resolveActiveTab(tab, isLoggedIn)).toBe(expected);
	});
});
