import { ADMIN_ID } from "~/features/admin/admin-constants";
import { calendarSlot } from "./helpers/calendar-slot";
import { expect, expectNoErrorPage, test } from "./helpers/playwright";
import { BuildsPage } from "./pages/builds/builds-page";
import { WeaponBuildsPage } from "./pages/builds/weapon-builds-page";
import { CalendarPage } from "./pages/calendar/calendar-page";
import { FrontPage } from "./pages/front-page/front-page";
import { ContributionsPage } from "./pages/info/contributions-page";
import { FaqPage } from "./pages/info/faq-page";
import { LinksPage } from "./pages/info/links-page";
import { SupportPage } from "./pages/info/support-page";
import { ErrorPage } from "./pages/layout/error-page";
import { LogInPopover } from "./pages/layout/log-in-popover";
import { TopRightButtons } from "./pages/layout/top-right-buttons";
import { ScannerPage } from "./pages/scanner/scanner-page";
import { TournamentPage } from "./pages/tournament/tournament-page";
import { UserPage } from "./pages/user/user-page";

const PUBLIC_USER = {
	discordId: "123456789012345678",
	defaultName: "Chirpy",
};
const BUILD_WEAPON_ID = 40;
const BUILD_WEAPON_SLUG = "splattershot";
const EVENT_NAME = "Ink Clash Open";
const TOURNAMENT_NAME = "Public Pages Cup";
const ICS_EVENT_NAME = "ICS Feed Cup";

test.describe("Public pages", () => {
	test("renders public pages for a logged-out visitor", async ({
		page,
		factories,
	}) => {
		const user = await factories.UserFactory.create({
			discordId: PUBLIC_USER.discordId,
			defaultName: PUBLIC_USER.defaultName,
		});
		await factories.BuildFactory.create({
			ownerId: user.id,
			weaponSplIds: [BUILD_WEAPON_ID],
		});
		const eventSlot = calendarSlot();
		const startTimes = [eventSlot.startTime];
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: EVENT_NAME,
			startTimes,
		});
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: TOURNAMENT_NAME,
			startTimes,
		});

		const front = new FrontPage(page);
		await front.goto();
		await expectNoErrorPage(page);
		await expect(front.locators.welcomeBanner).toBeVisible();

		const welcome = await front.openWelcomeBanner();
		await expect(welcome.locators.heading).toBeVisible();

		const userPage = new UserPage(page);
		await userPage.goto(user.id);
		await expectNoErrorPage(page);
		await expect(
			userPage.usernameHeading(PUBLIC_USER.defaultName),
		).toBeVisible();

		const builds = new BuildsPage(page);
		await builds.goto();
		await expectNoErrorPage(page);
		await builds.weaponLink(BUILD_WEAPON_ID).click();
		const weaponBuilds = new WeaponBuildsPage(page);
		await expect(weaponBuilds.locators.buildCards).toHaveCount(1);

		const calendar = new CalendarPage(page);
		await calendar.goto(eventSlot.day);
		await expectNoErrorPage(page);
		await expect(calendar.tournamentCard(EVENT_NAME)).toBeVisible();
		await expect(calendar.tournamentCard(TOURNAMENT_NAME)).toBeVisible();

		const tournamentPage = new TournamentPage(page);
		await tournamentPage.goto(tournament.id);
		await expectNoErrorPage(page);
		await expect(tournamentPage.heading(TOURNAMENT_NAME)).toBeVisible();

		const faq = new FaqPage(page);
		await faq.goto();
		await expectNoErrorPage(page);
		await expect(faq.question("What is the Plus Server?")).toBeVisible();

		const support = new SupportPage(page);
		await support.goto();
		await expectNoErrorPage(page);
		await expect(support.locators.patreonLink).toBeVisible();
		await expect(support.perk("Ad-free browsing")).toBeVisible();

		const contributions = new ContributionsPage(page);
		await contributions.goto();
		await expectNoErrorPage(page);
		await expect(contributions.contributor("hfcRed")).toBeVisible();

		const links = new LinksPage(page);
		await links.goto();
		await expectNoErrorPage(page);
		await expect(links.resourceLink("Inkipedia")).toBeVisible();

		// anyone can capture and scan; only uploading needs a login
		const scanner = new ScannerPage(page);
		await scanner.goto();
		await expectNoErrorPage(page);
		await expect(page).toHaveURL(/\/scanner$/);
		await expect(scanner.locators.startCaptureButton).toBeVisible();
	});

	test("prompts a logged out visitor to log in when using search", async ({
		page,
	}) => {
		const weaponBuilds = new WeaponBuildsPage(page);
		await weaponBuilds.goto(BUILD_WEAPON_SLUG);

		const logInPopover = new LogInPopover(page);

		await new TopRightButtons(page).locators.searchButton.click();
		await expect(logInPopover.locators.logInButton).toBeVisible();
	});

	test("redirects moved URLs, renders 404 for unknown ones and serves the calendar feed", async ({
		page,
		factories,
	}) => {
		// the feed answers 204 with nothing to list
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			name: ICS_EVENT_NAME,
			startTimes: [calendarSlot(1).startTime],
		});

		const errorPage = new ErrorPage(page);
		await errorPage.goto("/u");
		await expect(page).toHaveURL("/?search=open&type=users");
		await expect(new FrontPage(page).locators.welcomeBanner).toBeVisible();
		await expect(errorPage.locators.root).toHaveCount(0);

		await errorPage.goto("/this-page-does-not-exist");
		await expect(errorPage.locators.root).toBeVisible();
		await expect(errorPage.locators.notFoundHeading).toBeVisible();
		expect(await errorPage.responseStatus("/this-page-does-not-exist")).toBe(
			404,
		);

		const calendar = new CalendarPage(page);
		const feed = await calendar.fetchICalFeed();
		expect(feed.status).toBe(200);
		// which events the feed lists is covered by the loader's unit test
		expect(feed.body).toContain("BEGIN:VCALENDAR");
		expect(feed.body).toContain(ICS_EVENT_NAME);
	});
});
