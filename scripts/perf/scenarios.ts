/**
 * What the comparison measures (plan Phase 6 metric table), with ids picked from `db-sandbox.sqlite3`:
 * Paint of Pride (tournament 4602, 147 teams, finalized), Tenkai's 250 builds, the admin user (274)
 * as the logged in viewer. Mutations use matches still open in the sandbox (both apps get their own
 * database copy, so each app reports on the same match).
 */
import type { Page } from "@playwright/test";
import type { NavigationStep } from "./client-metrics.ts";

export const SERVER_PAGES = [
	"/",
	"/to/4602/teams",
	"/leaderboards",
	"/u/sendou",
	"/u/tenkai_spl/builds",
	"/builds/splattershot",
	"/calendar",
	"/q",
];

/** Pages whose load is measured in the browser (critical JS on the first two). */
export const LOAD_PAGES = ["/", "/u/sendou", "/to/4602/brackets"];

export const CRITICAL_JS_PAGES = ["/", "/u/sendou"];

/** Clicked through from the front page: a tournament, its teams tab, the leaderboards, a user. */
export const NAVIGATION_CHAIN: { start: string; steps: NavigationStep[] } = {
	start: "/",
	steps: [
		{ link: 'main a[href^="/to/"]' },
		{ link: 'main a[href$="/teams"]' },
		{ link: 'a[href="/leaderboards"]' },
		{ link: 'main a[href^="/u/"]' },
	],
};

export const TOURNAMENT_TABS: { start: string; steps: NavigationStep[] } = {
	start: "/to/4602/teams",
	steps: [
		{ link: 'a[href="/to/4602/brackets"]' },
		{ link: 'a[href="/to/4602/results"]' },
		{ link: 'a[href="/to/4602/teams"]' },
	],
};

export const REVALIDATION_PAGES = ["/to/4602/teams", "/to/4602/brackets"];

export const HEAP_LOOP = [
	"/",
	"/leaderboards",
	"/u/sendou",
	"/to/4602/teams",
	"/calendar",
	"/builds/splattershot",
	"/u/tenkai_spl/builds",
	"/to/4602/brackets",
	"/q",
	"/u/sendou/results",
	"/",
	"/leaderboards",
	"/u/sendou",
	"/to/4602/teams",
	"/calendar",
	"/builds/splattershot",
	"/u/tenkai_spl/builds",
	"/to/4602/brackets",
	"/q",
	"/u/sendou/results",
	"/",
];

export interface InteractionScenario {
	name: string;
	url: string;
	prepare?: (page: Page) => Promise<void>;
	act: (page: Page) => Promise<void>;
}

export const INTERACTIONS: InteractionScenario[] = [
	{
		name: "open weapon select (~150 options)",
		url: "/u/sendou/builds/new",
		act: async (page) => {
			await page.getByTestId("weapon-select").click();
			await page.getByRole("listbox").waitFor({ state: "visible" });
			await page.waitForTimeout(300);
		},
	},
	{
		name: "type in global search",
		url: "/",
		prepare: async (page) => {
			await page.getByRole("link", { name: /^Search/ }).click();
			await page
				.getByRole("dialog", { name: "Search" })
				.waitFor({ state: "visible" });
			await page.waitForTimeout(300);
		},
		act: async (page) => {
			await page
				.getByPlaceholder("Search...")
				.pressSequentially("splatoon", { delay: 120 });
			await page.waitForTimeout(800);
		},
	},
];

export interface MutationScenario {
	name: string;
	viewer: number;
	/** One url per measured round; every app reports on the same one in its own database. */
	urls: string[];
	/** Unmeasured setup on the loaded page before the action. */
	prepare?: (page: Page) => Promise<void>;
	act: (page: Page, round: number) => Promise<void>;
}

export const MUTATIONS: MutationScenario[] = [
	{
		name: "save a setting",
		viewer: 274,
		urls: Array.from({ length: 6 }, () => "/settings?tab=preferences"),
		act: async (page) => {
			await page
				.getByLabel("Builds: Disable automatic ability sorting")
				.click({ force: true });
		},
	},
	{
		name: "report a tournament score",
		viewer: 274,
		urls: ["/to/3839/matches/139522", "/to/4847/matches/164538"],
		prepare: async (page) => {
			await page.getByRole("tab", { name: "Action" }).click();
			await page.getByTestId("winner-radio-1").waitFor({ state: "visible" });
		},
		act: async (page) => {
			await page.getByTestId("winner-radio-1").click({ force: true });
			await page.getByTestId("report-score-button").click();
		},
	},
];
