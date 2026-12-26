import type { Page } from "@playwright/test";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import {
	BADGES_PAGE,
	BUILDS_PAGE,
	CALENDAR_PAGE,
	FAQ_PAGE,
	SENDOUQ_PAGE,
	teamPage,
	weaponBuildPage,
} from "~/utils/urls";
import {
	expect,
	expectIsHydrated,
	impersonate,
	MOBILE_VIEWPORT,
	navigate,
	TABLET_VIEWPORT,
	test,
} from "./helpers/playwright";
import { AnalyzerPage } from "./pages/analyzer/analyzer-page";
import { BadgesPage } from "./pages/badges/badges-page";
import { BuildsPage } from "./pages/builds/builds-page";
import { FaqPage } from "./pages/info/faq-page";
import { ErrorPage } from "./pages/layout/error-page";
import { MobileNav } from "./pages/layout/mobile-nav";
import { SideNav } from "./pages/layout/side-nav";
import { TopNavMenus } from "./pages/layout/top-nav-menus";
import { TeamPage } from "./pages/team/team-page";

const SENDOUQ_TITLE = /SendouQ/;
const SPLATTERSHOT_ID = 40;

const isQueryRequest = (url: URL) => url.pathname.startsWith("/_server/data/");

test.describe("Navigation", () => {
	topNavMenuTests();
	mobileNavigationTests();
	teamShortcutTests();
	missingFileTests();
	failedRefreshTests();
	preloadTests();
	errorPageTests();
});

// the mobile nav menu is a native popover of links, so it works before
// hydration too, or with scripts turned off altogether; the other mobile panels
// and the top nav menus open only once hydrated (see docs/site/src/content/docs/dev/overlays.mdx)
test.describe("Navigation without JavaScript", () => {
	test.use({ javaScriptEnabled: false });

	mobileNavigationTests();
});

function topNavMenuTests() {
	test("desktop navigation", async ({ page }) => {
		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		const topNav = new TopNavMenus(page);
		await topNav.open();
		await expect(topNav.link("SendouQ")).toBeVisible();
		await expect(topNav.link("Scrims")).toBeVisible();

		await topNav.link("SendouQ").click();
		await expect(page).toHaveURL(SENDOUQ_PAGE);
		await expect(page).toHaveTitle(SENDOUQ_TITLE);
		await expect(topNav.link("SendouQ")).not.toBeVisible();

		await topNav.open();
		await topNav.link("Analyzer").click();
		await expect(page).toHaveURL(/\/analyzer/);
		await expect(new AnalyzerPage(page).locators.weaponLanding).toBeVisible();

		await topNav.quickAccessLink("Builds").click();
		await expect(page).toHaveURL(/\/builds/);
		// the analyzer lists the same weapons, linking elsewhere
		await expect(
			new BuildsPage(page).weaponLink(SPLATTERSHOT_ID),
		).toHaveAttribute("href", weaponBuildPage("splattershot"));
	});

	test("tablet navigation", async ({ page }) => {
		await page.setViewportSize(TABLET_VIEWPORT);
		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		const topNav = new TopNavMenus(page);
		await topNav.open();
		await expect(topNav.link("SendouQ")).toBeVisible();
		await topNav.close();

		await expect(new MobileNav(page).tab("menu")).not.toBeVisible();
	});
}

function mobileNavigationTests() {
	test("mobile navigation", async ({ page }) => {
		await page.setViewportSize(MOBILE_VIEWPORT);
		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		const mobileNav = new MobileNav(page);
		await expect(mobileNav.tab("menu")).toBeVisible();
		await expect(mobileNav.tab("friends")).toBeVisible();
		await expect(mobileNav.tab("tourneys")).toBeVisible();
		await expect(mobileNav.tab("chat")).toBeVisible();
		await expect(mobileNav.tab("you")).toBeVisible();

		await mobileNav.openPanel("menu");
		await expect(mobileNav.menuLink("Analyzer")).toBeVisible();
		await expect(mobileNav.menuLink("Builds")).toBeVisible();
		await mobileNav.menuLink("SendouQ").click();
		await expect(page).toHaveURL(SENDOUQ_PAGE);
		await expect(page).toHaveTitle(SENDOUQ_TITLE);
		await expect(mobileNav.menuLink("SendouQ")).not.toBeVisible();
	});
}

function teamShortcutTests() {
	test("my team shortcut navigates to the team page on desktop", async ({
		page,
		factories,
	}) => {
		const team = await factories.TeamFactory.create({
			memberUserIds: [NZAP_TEST_ID],
		});

		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		await new SideNav(page).locators.footerTeamLink.click();
		await expect(page).toHaveURL(teamPage(team.customUrl));
		await expect(new TeamPage(page).name(team.name)).toBeVisible();
	});

	test("mobile you panel shows the user and their team shortcut", async ({
		page,
		factories,
	}) => {
		const team = await factories.TeamFactory.create({
			memberUserIds: [NZAP_TEST_ID],
		});

		await page.setViewportSize(MOBILE_VIEWPORT);
		await impersonate(page, NZAP_TEST_ID);
		await navigate({ page, url: "/" });

		const mobileNav = new MobileNav(page);
		await mobileNav.openPanel("menu");
		await mobileNav.switchPanel("you");
		await expect(mobileNav.locators.youPanelUsername).toBeVisible();

		await mobileNav.closePanel();
		await expect(mobileNav.locators.youPanelUsername).not.toBeVisible();

		await mobileNav.openPanel("you");
		await mobileNav.locators.youPanelTeamLink.click();
		await expect(page).toHaveURL(teamPage(team.customUrl));
		await expect(new TeamPage(page).name(team.name)).toBeVisible();
	});
}

function missingFileTests() {
	test("going back loads the document when the page's file is gone, as after a deploy", async ({
		page,
	}) => {
		await navigate({ page, url: BADGES_PAGE });
		await new TopNavMenus(page).quickAccessLink("Calendar").click();
		await expect(page).toHaveURL(CALENDAR_PAGE);
		await page.reload();
		await expectIsHydrated(page);

		let isDocumentLoaded = false;
		page.on("request", (request) => {
			if (request.isNavigationRequest()) isDocumentLoaded = true;
		});
		await page.route(/\/assets\/badges-[^/]*\.js/, (route) =>
			isDocumentLoaded ? route.continue() : route.fulfill({ status: 404 }),
		);
		await page.goBack({ waitUntil: "commit" });

		await expect(page).toHaveURL(BADGES_PAGE);
		await expect(new BadgesPage(page).locators.searchInput).toBeVisible();
	});
}

function failedRefreshTests() {
	test("opens a page at once when back online after a refresh failed", async ({
		page,
	}) => {
		await navigate({ page, url: BUILDS_PAGE });

		const refreshFailedTwice = waitForFailedRetry(page);
		await page.context().setOffline(true);
		await new TopNavMenus(page).quickAccessLink("Builds").click();
		await refreshFailedTwice;
		await page.context().setOffline(false);
		await new FaqPage(page).openFromFooter();

		await expect(page).toHaveURL(FAQ_PAGE, { timeout: 3_000 });
	});

	test("opens a page at once when the server answers again after a refresh failed", async ({
		page,
	}) => {
		await navigate({ page, url: BUILDS_PAGE });

		const refreshFailedTwice = waitForFailedRetry(page);
		await page.route(isQueryRequest, (route) => route.abort());
		await new TopNavMenus(page).quickAccessLink("Builds").click();
		await refreshFailedTwice;
		await page.unroute(isQueryRequest);
		await new TopNavMenus(page).quickAccessLink("Calendar").click();

		await expect(page).toHaveURL(CALENDAR_PAGE, { timeout: 3_000 });
	});
}

function preloadTests() {
	test("preloads a page once the pointer rests on its link, not as the keyboard passes it", async ({
		page,
	}) => {
		await navigate({ page, url: BADGES_PAGE });
		const topNav = new TopNavMenus(page);
		const queryRequests: string[] = [];
		page.on("request", (request) => {
			if (isQueryRequest(new URL(request.url())))
				queryRequests.push(request.url());
		});

		await topNav.quickAccessLink("Scrims").focus();
		await page.keyboard.press("Tab");
		await expect(topNav.quickAccessLink("Calendar")).toBeFocused();
		await topNav.quickAccessLink("Builds").hover();

		await expect
			.poll(() => queryRequests)
			.toContainEqual(expect.stringContaining("weaponsWithBuildCount"));
		expect(queryRequests.join()).not.toMatch(/scrim|calendar/i);
	});
}

function errorPageTests() {
	test("going back from an error page returns to where the page was scrolled", async ({
		page,
	}) => {
		const scrollY = () => page.evaluate(() => window.scrollY);
		// this page is taller than the error page here, at desktop width the sidebar makes them equally tall
		await page.setViewportSize(TABLET_VIEWPORT);
		await navigate({ page, url: BUILDS_PAGE });
		await page.evaluate(() => window.scrollTo(0, 1_200));
		await expect.poll(scrollY).toBe(1_200);

		await page.route(isQueryRequest, (route) => route.fulfill({ status: 404 }));
		// unlike a click, doesn't scroll the link into view
		await new TopNavMenus(page)
			.quickAccessLink("Calendar")
			.dispatchEvent("click");
		const errorPage = new ErrorPage(page);
		await expect(errorPage.locators.notFoundHeading).toBeVisible();
		await page.goBack();

		await expect(errorPage.locators.root).not.toBeAttached();
		await expect.poll(scrollY).toBe(1_200);
	});
}

/** Resolves once a query every page reads failed and so did its first retry, the next one being at least 5 seconds away. */
async function waitForFailedRetry(page: Page) {
	let failures = 0;

	await page.waitForEvent("requestfailed", (request) => {
		if (request.url().includes("/_server/data/readViewer-")) failures++;

		return failures === 2;
	});
}
