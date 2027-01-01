import { describe, expect, test } from "vitest";
import type { LoggedInUser } from "~/features/auth/core/user";
import * as NavShortcuts from "./NavShortcuts";

const USER = {
	id: 1,
	username: "Tester",
	discordId: "79237403620945920",
	customUrl: null,
	roles: [],
} as unknown as LoggedInUser;

const TEAM: NavShortcuts.Membership = {
	key: "team-1",
	name: "Team Olive",
	url: "/t/team-olive",
	logoUrl: null,
};

const loggedInGroups = NavShortcuts.groups({ user: USER, memberships: [TEAM] });

const quickAccessKeys = (keys: NavShortcuts.Key[] | undefined) =>
	NavShortcuts.quickAccess({ keys, groups: loggedInGroups }).map(
		(shortcut) => shortcut.key,
	);

describe("NavShortcuts.groups", () => {
	test("ends with the user's own things when logged in", () => {
		const own = loggedInGroups.at(-1);

		expect(own?.name).toBe("you");
		expect(own?.shortcuts.map((shortcut) => shortcut.key)).toEqual([
			"profile",
			"team-1",
		]);
	});

	test("has no group of own things when logged out", () => {
		const names = NavShortcuts.groups({ user: undefined, memberships: [] }).map(
			(group) => group.name,
		);

		expect(names).toEqual(["compete", "learn", "create", "explore"]);
	});

	test("lists the admin page for staff only", () => {
		const hasAdmin = (user: LoggedInUser) =>
			NavShortcuts.groups({ user, memberships: [] }).some((group) =>
				group.shortcuts.some((shortcut) => shortcut.key === "admin"),
			);

		expect(hasAdmin(USER)).toBe(false);
		expect(hasAdmin({ ...USER, roles: ["STAFF"] })).toBe(true);
	});
});

describe("NavShortcuts.quickAccess", () => {
	test("never customized is a default pick of pages, without the user's own things", () => {
		const keys = quickAccessKeys(undefined);

		expect(keys[0]).toBe("sendouq");
		expect(keys).toContain("trophies");
		expect(keys).not.toContain("profile");
		expect(keys).not.toContain("team-1");
	});

	test.each<{
		why: string;
		keys: NavShortcuts.Key[];
		expected: NavShortcuts.Key[];
	}>([
		{
			why: "keeps the picked order",
			keys: ["team-1", "plans", "profile", "builds"],
			expected: ["team-1", "plans", "profile", "builds"],
		},
		{
			why: "leaves out a team the user is not in",
			keys: ["team-2", "plans"],
			expected: ["plans"],
		},
		{
			why: "leaves out a page the user can't see",
			keys: ["admin", "plans"],
			expected: ["plans"],
		},
		{ why: "nothing picked shows nothing", keys: [], expected: [] },
	])("$why", ({ keys, expected }) => {
		expect(quickAccessKeys(keys)).toEqual(expected);
	});
});

describe("NavShortcuts.isKey", () => {
	test.each([
		["calendar", true],
		["object-damage-calculator", true],
		["profile", true],
		["team-12", true],
		["org-3", true],
		["org-0", false],
		["org-3x", false],
		["team-", false],
		["settings", false],
		[3, false],
	])("%s -> %s", (value, expected) => {
		expect(NavShortcuts.isKey(value)).toBe(expected);
	});
});
