import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { calendarSlot } from "./helpers/calendar-slot";
import {
	expect,
	impersonate,
	MOBILE_VIEWPORT,
	test,
} from "./helpers/playwright";
import { BuildsPage } from "./pages/builds/builds-page";
import { CalendarPage } from "./pages/calendar/calendar-page";
import { FrontPage } from "./pages/front-page/front-page";
import { MobileNav } from "./pages/layout/mobile-nav";
import { SettingsPage } from "./pages/settings/settings-page";
import { TournamentPage } from "./pages/tournament/tournament-page";
import { UserPage } from "./pages/user/user-page";

const SPLATTERSHOT_ID = 40;

test.describe("Mobile smoke", () => {
	test("moves through common pages via the mobile nav and saves a setting", async ({
		page,
		factories,
	}) => {
		const tournamentSlot = calendarSlot(2);
		const tournament = await factories.TournamentFactory.create({
			authorId: ADMIN_ID,
			name: "Mobile Cup",
			startTimes: [tournamentSlot.startTime],
		});
		await factories.TournamentTeamFactory.create({
			tournamentId: tournament.id,
			memberUserIds: [NZAP_TEST_ID],
		});

		await page.setViewportSize(MOBILE_VIEWPORT);
		await impersonate(page, NZAP_TEST_ID);

		const front = new FrontPage(page);
		await front.goto();
		await expect(front.locators.welcomeBanner).toBeVisible();

		const mobileNav = new MobileNav(page);
		await mobileNav.openPanel("tourneys");
		await mobileNav.eventItem("Mobile Cup").click();
		await expect(page).toHaveURL(new RegExp(`/to/${tournament.id}`));
		await expect(
			new TournamentPage(page).nameHeading("Mobile Cup"),
		).toBeVisible();

		await mobileNav.openPanel("menu");
		await mobileNav.menuLink("Builds").click();
		await expect(page).toHaveURL(/\/builds/);
		const builds = new BuildsPage(page);
		// on mobile the category is picked before its weapons are shown
		await builds.categoryLink("Shooters").click();
		await expect(builds.weaponLink(SPLATTERSHOT_ID)).toBeVisible();

		await mobileNav.openPanel("menu");
		await mobileNav.menuLink("Calendar").click();
		await expect(page).toHaveURL(/\/calendar/);
		const calendar = new CalendarPage(page);
		await expect(calendar.locators.todayHeader).toBeVisible();
		// the calendar opens at the current week, which the tournament is not in late on a Sunday
		await calendar.goto(tournamentSlot.day);
		await expect(calendar.tournamentCard("Mobile Cup")).toBeVisible();

		await mobileNav.openPanel("you");
		await mobileNav.locators.youPanelUsername.click();
		await expect(page).toHaveURL(/\/u\//);

		const userPage = new UserPage(page);
		await expect(userPage.locators.editProfileButton).toBeVisible();

		await mobileNav.openPanel("you");
		await mobileNav.locators.youPanelSettingsLink.click();
		await expect(page).toHaveURL(/\/settings/);

		const settings = new SettingsPage(page);
		await settings.openFromMenu("Preferences");
		await settings.checkDisableBuildAbilitySortingToggle();

		await settings.reload();
		await expect(settings.locators.buildAbilitySortingToggle).toBeChecked();

		await settings.goto();
		await settings.logOut();
	});
});
