/**
 * What the top nav links to: the site's pages in the Menu's groups and, for a logged in user, their own profile,
 * teams and organizations. The quick access icons next to the Menu are a pick of these, saved as their keys.
 */
import type { LoggedInUser } from "~/features/auth/core/user";
import type { SidebarData } from "~/features/layout/api/root-queries";
import { userPage } from "~/utils/urls";
import { ADMIN_NAV_ITEM, showsStaffOnlyNavItems } from "./nav-items";

/** `name` is the `common:pages` key, also the nav icon unless `icon` is given */
const PAGES = [
	{ name: "sendouq", url: "q" },
	{ name: "calendar", url: "calendar" },
	{ name: "scrims", url: "scrims" },
	{ name: "lobbies", url: "lobbies" },
	{ name: "lfg", url: "lfg" },
	{ name: "leaderboards", url: "leaderboards" },
	{ name: "xsearch", url: "xsearch" },
	{ name: "trophies", url: "trophies" },
	{ name: "builds", url: "builds" },
	{ name: "analyzer", url: "analyzer" },
	{ name: "object-damage-calculator", url: "object-damage-calculator" },
	{ name: "comp-analyzer", url: "comp-analyzer" },
	{ name: "plans", url: "plans" },
	{ name: "scanner", url: "scanner" },
	{ name: "vods", url: "vods" },
	{ name: "art", url: "art" },
	{ name: "tier-list-maker", url: "tier-list-maker" },
	{ name: "plus", url: "plus/suggestions" },
	ADMIN_NAV_ITEM,
] as const;

type Page = (typeof PAGES)[number];
type PageName = Page["name"];

/** The Menu's columns, grouped by what people come to do */
const PAGE_GROUPS: Array<{
	name: "compete" | "learn" | "create" | "explore";
	pages: PageName[];
}> = [
	{
		name: "compete",
		pages: ["sendouq", "calendar", "scrims", "lobbies", "lfg"],
	},
	{
		name: "learn",
		pages: [
			"builds",
			"analyzer",
			"object-damage-calculator",
			"comp-analyzer",
			"vods",
		],
	},
	{
		name: "create",
		pages: ["plans", "tier-list-maker", "art", "scanner"],
	},
	{
		name: "explore",
		pages: ["leaderboards", "xsearch", "trophies", "plus", "admin"],
	},
];

/** Most visited first */
const DEFAULT_QUICK_ACCESS: Key[] = [
	"sendouq",
	"scrims",
	"calendar",
	"builds",
	"plans",
	"scanner",
	"vods",
	"analyzer",
	"object-damage-calculator",
	"lobbies",
	"lfg",
	"leaderboards",
	"xsearch",
	"comp-analyzer",
	"tier-list-maker",
	"art",
	"trophies",
	"plus",
];

const PAGE_BY_NAME = new Map<string, Page>(
	PAGES.map((page) => [page.name, page]),
);

const MEMBERSHIP_KEY_REGEX = /^(team|org)-[1-9]\d*$/;

export type Key = PageName | "profile" | `team-${number}` | `org-${number}`;

/** A team or organization of the logged in user */
export type Membership = SidebarData["teams"][number];

export type Shortcut = { key: Key; href: string } & (
	| { type: "page"; page: Page }
	| { type: "profile"; user: LoggedInUser }
	| { type: "membership"; membership: Membership }
);

export interface Group {
	name: (typeof PAGE_GROUPS)[number]["name"] | "you";
	shortcuts: Shortcut[];
}

/** Everything the viewer can go to. The "you" group is last and only there when logged in. */
export function groups(args: {
	user: LoggedInUser | undefined;
	memberships: Membership[];
}): Group[] {
	const result: Group[] = PAGE_GROUPS.map((group) => ({
		name: group.name,
		shortcuts: group.pages
			.filter((name) => isPageShown(name, args.user))
			.map(pageShortcut),
	}));
	if (!args.user) return result;

	return [
		...result,
		{
			name: "you",
			shortcuts: [
				{
					type: "profile",
					key: "profile",
					href: userPage(args.user),
					user: args.user,
				},
				...args.memberships.map((membership) => ({
					type: "membership" as const,
					key: membership.key,
					href: membership.url,
					membership,
				})),
			],
		},
	];
}

/** The shortcuts of the quick access icons in order, leaving out those not in `groups` (e.g. a team since left). */
export function quickAccess(args: {
	/** `undefined` = never customized */
	keys: Key[] | undefined;
	groups: Group[];
}): Shortcut[] {
	const byKey = new Map(
		args.groups
			.flatMap((group) => group.shortcuts)
			.map((shortcut) => [shortcut.key, shortcut]),
	);

	return (args.keys ?? DEFAULT_QUICK_ACCESS).flatMap(
		(key) => byKey.get(key) ?? [],
	);
}

export function isKey(value: unknown): value is Key {
	return (
		typeof value === "string" &&
		(value === "profile" ||
			PAGE_BY_NAME.has(value) ||
			MEMBERSHIP_KEY_REGEX.test(value))
	);
}

function pageShortcut(name: PageName): Shortcut {
	const page = PAGE_BY_NAME.get(name)!;

	return { type: "page", key: name, href: `/${page.url}`, page };
}

function isPageShown(name: PageName, user: LoggedInUser | undefined) {
	return name !== "admin" || showsStaffOnlyNavItems(user);
}
