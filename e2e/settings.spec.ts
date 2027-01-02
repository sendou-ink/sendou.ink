import path from "node:path";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import type {
	BuildAbilitiesTuple,
	StageId,
} from "~/modules/in-game-lists/types";
import { calendarSlot } from "./helpers/calendar-slot";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import { createRosters } from "./helpers/rosters";
import { WeaponBuildsPage } from "./pages/builds/weapon-builds-page";
import { CalendarPage } from "./pages/calendar/calendar-page";
import { FaqPage } from "./pages/info/faq-page";
import { TopNavMenus } from "./pages/layout/top-nav-menus";
import { MatchProfilePage } from "./pages/settings/match-profile-page";
import { SettingsPage } from "./pages/settings/settings-page";
import { TournamentBracketsPage } from "./pages/tournament/tournament-brackets-page";
import { TournamentResultsPage } from "./pages/tournament/tournament-results-page";

const LUNA_BLASTER_ID = 200;
const TEST_IMAGE_PATH = path.join(
	import.meta.dirname,
	"fixtures/test-image.png",
);

// sorted, the main abilities come in the order QR, SSU, ISM
const UNSORTED_ABILITIES: BuildAbilitiesTuple = [
	["ISM", "SS", "SS", "SS"],
	["SSU", "SS", "SS", "SS"],
	["QR", "SS", "SS", "SS"],
];

const TWELVE_HOUR_TIME = /^\d{1,2}:\d{2}\s[AP]M$/;
const TWENTY_FOUR_HOUR_TIME = /^\d{1,2}:\d{2}$/;

test.describe("Settings", () => {
	test("updates 'disableBuildAbilitySorting'", async ({ page, factories }) => {
		await factories.BuildFactory.create({
			ownerId: ADMIN_ID,
			weaponSplIds: [LUNA_BLASTER_ID],
			abilities: UNSORTED_ABILITIES,
		});

		await impersonate(page);

		const weaponBuilds = new WeaponBuildsPage(page);
		await weaponBuilds.goto("luna-blaster");

		const firstAbility = weaponBuilds.buildCard(0).abilities.first();
		await expect(firstAbility).toHaveAttribute("data-testid", "QR-ability");

		const settings = new SettingsPage(page);
		await settings.disableBuildAbilitySorting();

		await weaponBuilds.goto("luna-blaster");

		await expect(firstAbility).toHaveAttribute("data-testid", "ISM-ability");
	});

	test("customizes the quick access icons of the top nav", async ({
		page,
		factories,
	}) => {
		await factories.TournamentOrganizationFactory.create({
			name: "Kraken Org",
			ownerId: ADMIN_ID,
		});
		await impersonate(page);
		const settings = new SettingsPage(page);
		const topNav = new TopNavMenus(page);
		await settings.goto("preferences");
		const defaultNames = await topNav.quickAccessNames();
		expect(defaultNames.length).toBeGreaterThan(0);

		await settings.removeAllQuickAccess();
		await expect.poll(() => topNav.quickAccessNames()).toEqual([]);

		await settings.addQuickAccess("Planner");
		await settings.addQuickAccess("Builds");
		await settings.addQuickAccess("Kraken Org");
		await settings.moveQuickAccessBack("Kraken Org");
		await settings.removeQuickAccess("Planner");

		await settings.reload();
		await expect
			.poll(() => topNav.quickAccessNames())
			.toEqual(["Kraken Org", "Builds"]);
		await topNav.quickAccessLink("Kraken Org").click();
		await expect(page).toHaveURL(/\/org\/kraken-org/);

		await settings.goto("preferences");
		await settings.resetQuickAccess();
		await expect.poll(() => topNav.quickAccessNames()).toEqual(defaultNames);
	});

	test("starts from the top of the page when the tab is changed", async ({
		page,
	}) => {
		await impersonate(page);

		const settings = new SettingsPage(page);
		await settings.goto("profile");
		await page.mouse.wheel(0, 400);
		await expect.poll(() => settings.scrollY()).toBeGreaterThan(0);

		await settings.selectTab("Theme");

		await expect(settings.locators.themeSelect).toBeVisible();
		await expect.poll(() => settings.scrollY()).toBe(0);
	});

	test("keeps unsaved edits when the open tab is clicked", async ({ page }) => {
		await impersonate(page);

		const settings = new SettingsPage(page);
		await settings.goto();
		await settings.locators.customNameInput.fill("Edited");

		await settings.selectTab("Profile");
		await isNotVisible(settings.locators.unsavedChangesWarning);
		await expect(settings.locators.customNameInput).toHaveValue("Edited");

		await settings.selectTab("Theme");
		await expect(settings.locators.unsavedChangesWarning).toBeVisible();
	});

	test("updates clock format preference", async ({ page, factories }) => {
		// the clock header only renders above a day's events
		const eventSlot = calendarSlot();
		await factories.CalendarEventFactory.create({
			authorId: ADMIN_ID,
			startTimes: [eventSlot.startTime],
		});

		await impersonate(page);

		const calendar = new CalendarPage(page);
		await calendar.goto(eventSlot.day);

		const clockTime = calendar.locators.clockHeaderTimes.first();
		await expect(clockTime).toHaveText(TWELVE_HOUR_TIME);

		const settings = new SettingsPage(page);
		await settings.setClockFormat("24h");

		await calendar.goto(eventSlot.day);

		await expect(clockTime).toHaveText(TWENTY_FOUR_HOUR_TIME);
	});

	test("switches language to Japanese, persists it across pages and restores English", async ({
		page,
	}) => {
		const settings = new SettingsPage(page);
		const faq = new FaqPage(page);

		await settings.goto("locale");
		await expect(settings.locators.pageHeading).toHaveText("Settings");

		await settings.selectLanguage("日本語");
		await expect(settings.locators.pageHeading).toHaveText("設定");

		const loadedStartupChunks: string[] = [];
		page.on("request", (request) => {
			const { pathname } = new URL(request.url());
			if (/\/startup-[^/]+\.js$/.test(pathname)) {
				loadedStartupChunks.push(pathname);
			}
		});

		// full page load without the lng param -> the language comes from the cookie;
		// the faq namespace is registered via the route handle
		await faq.goto();
		await expect(faq.question("プラスサーバーとはなんですか?")).toBeVisible();
		// a script in another language brings that language's copy along
		expect(loadedStartupChunks).toEqual([
			expect.stringMatching(/^\/assets\/ja\//),
		]);
		page.removeAllListeners("request");

		await settings.goto("locale");
		await expect(settings.locators.pageHeading).toHaveText("設定");

		await settings.selectLanguage("English");
		await expect(settings.locators.pageHeading).toHaveText("Settings");

		await faq.goto();
		await expect(faq.question("What is the Plus Server?")).toBeVisible();
	});

	test("shows in-game names in the picked game language and the rest in the site's language", async ({
		page,
		factories,
	}) => {
		await factories.BuildFactory.create({
			ownerId: ADMIN_ID,
			weaponSplIds: [LUNA_BLASTER_ID],
		});

		const settings = new SettingsPage(page);
		const weaponBuilds = new WeaponBuildsPage(page);

		await settings.goto("locale");
		await settings.selectGameLanguage("日本語");

		await weaponBuilds.goto("luna-blaster");
		await expect(
			weaponBuilds.buildCard(0).weaponImage("ノヴァブラスター"),
		).toBeVisible();
		await expect(weaponBuilds.locators.abilityStatsTab).toBeVisible();
	});

	test("persists sound settings and dark/light theme across reload", async ({
		page,
	}) => {
		await impersonate(page);

		const settings = new SettingsPage(page);
		await settings.goto("sounds");

		const likeSound = settings.soundCheckbox("Group invitation received");
		await expect(likeSound).toBeChecked();
		await likeSound.click();
		await expect(likeSound).not.toBeChecked();
		await settings.setSoundVolume("37");

		// default resolves to light (auto + light color scheme) so dark is a real change
		await settings.goto("theme");
		await settings.setTheme("Dark");
		await expect(settings.locators.htmlRoot).toHaveClass(/dark/);

		await settings.reload();
		await expect(settings.locators.htmlRoot).toHaveClass(/dark/);

		await settings.goto("sounds");
		await expect(likeSound).not.toBeChecked();
		await expect(settings.locators.volumeSlider).toHaveValue("37");

		await settings.goto("theme");
		await settings.setTheme("Light");
		await expect(settings.locators.htmlRoot).toHaveClass(/light/);
		await expect(settings.locators.htmlRoot).not.toHaveClass(/dark/);
	});

	test("customizes theme colors and resets them", async ({
		page,
		factories,
	}) => {
		// custom theme colors are a supporter perk
		await factories.UserFactory.grant(ADMIN_ID, { patronTier: 2 });

		await impersonate(page);

		const settings = new SettingsPage(page);
		await settings.goto("theme");

		await expect(settings.locators.baseHueSlider).toBeVisible();
		await expect.poll(() => settings.hasCustomTheme()).toBe(false);

		await settings.setBaseHue("120");
		await settings.saveTheme();
		await settings.reload();

		await expect.poll(() => settings.hasCustomTheme()).toBe(true);

		await settings.resetTheme();
		await settings.reload();

		await expect(settings.locators.baseHueSlider).toBeVisible();
		await expect.poll(() => settings.hasCustomTheme()).toBe(false);
	});
});

test.describe("Match profile map preferences", () => {
	test("shows win rates, sorts maps by them and edits the pool from the slots", async ({
		page,
		factories,
	}) => {
		const [ownGroup, opposingGroup] = await createRosters(factories, {
			teamCount: 2,
			anchorUserIds: [ADMIN_ID],
		});
		// alpha wins the first four maps, adding up to 1-3 on stage 1 and 7-1 on stage 2
		const playSet = (won: boolean, stageIds: StageId[]) =>
			factories.SQMatchFactory.create(
				{
					alphaUserIds: won ? ownGroup : opposingGroup,
					bravoUserIds: won ? opposingGroup : ownGroup,
					mapList: stageIds.map((stageId) => ({
						mode: "TC",
						stageId,
						source: "BOTH",
					})),
				},
				{ isConcluded: true },
			);
		await playSet(true, [1, 2, 2, 2, 3, 3, 3]);
		await playSet(true, [2, 2, 2, 2, 3, 3, 3]);
		await playSet(false, [1, 1, 1, 2, 3, 3, 3]);

		await impersonate(page);

		const matchProfile = new MatchProfilePage(page);
		await matchProfile.goto();

		await expect(matchProfile.maps.modeRow("TC")).toContainText("67%");

		await matchProfile.maps.selectModeTab("TC");
		await expect(matchProfile.maps.mapCards("TC").first()).toHaveAttribute(
			"data-testid",
			"map-pool-TC-1",
		);
		await matchProfile.maps.sortMaps("BEST");
		await expect(matchProfile.maps.mapCards("TC").first()).toHaveAttribute(
			"data-testid",
			"map-pool-TC-2",
		);
		await expect(matchProfile.maps.mapCards("TC").first()).toContainText("#1");

		await matchProfile.maps.mapButton("TC", 2).click();
		await matchProfile.maps.poolSlot("Hagglefish Market").click();
		await expect(matchProfile.maps.mapButton("TC", 2)).toHaveAttribute(
			"aria-pressed",
			"false",
		);

		await expect(matchProfile.maps.bannedMap("Wahoo World")).not.toBeVisible();
		await matchProfile.maps.bannedMapsToggle().click();
		await expect(matchProfile.maps.bannedMap("Wahoo World")).toBeVisible();
	});

	test("retains map selection when toggling a mode prefer -> avoid -> prefer", async ({
		page,
	}) => {
		await impersonate(page);

		const matchProfile = new MatchProfilePage(page);
		await matchProfile.goto();

		await matchProfile.maps.setModePreference("SZ", "Prefer");
		await matchProfile.maps.selectModeTab("SZ");
		await matchProfile.maps.mapButton("SZ", 1).click();
		await expect(matchProfile.maps.mapButton("SZ", 1)).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		// avoiding hides the picker, but the selection should be remembered
		await matchProfile.maps.setModePreference("SZ", "Avoid");
		await isNotVisible(matchProfile.maps.mapButton("SZ", 1));

		await matchProfile.maps.setModePreference("SZ", "Prefer");
		await matchProfile.maps.selectModeTab("SZ");
		await expect(matchProfile.maps.mapButton("SZ", 1)).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	test("can save 'zones only' after a now-avoided mode previously had a map pool", async ({
		page,
	}) => {
		await impersonate(page);

		const matchProfile = new MatchProfilePage(page);
		await matchProfile.goto();

		// stage 2 is not banned in TC
		await matchProfile.maps.setModePreference("SZ", "Prefer");
		await matchProfile.maps.selectModeTab("SZ");
		await matchProfile.maps.mapButton("SZ", 1).click();
		await matchProfile.maps.setModePreference("TC", "Prefer");
		await matchProfile.maps.selectModeTab("TC");
		await matchProfile.maps.mapButton("TC", 2).click();
		await matchProfile.save();

		await matchProfile.maps.setModePreference("TW", "Avoid");
		await matchProfile.maps.setModePreference("TC", "Avoid");
		await matchProfile.maps.setModePreference("RM", "Avoid");
		await matchProfile.maps.setModePreference("CB", "Avoid");
		await matchProfile.save();

		// the previously saved TC pool must not resurface as an invalid "pool for an avoided mode"
		await matchProfile.goto();

		await matchProfile.save();
		await isNotVisible(matchProfile.locators.avoidedModePoolError);
	});
});

test.describe("Spoiler-free mode", () => {
	test("censors bracket and reveals on click", async ({ page, factories }) => {
		const tournament = await createFinalizedTournament(factories);

		await impersonate(page);
		const settings = new SettingsPage(page);
		await settings.enableSpoilerFreeMode();

		const brackets = new TournamentBracketsPage(page);
		await brackets.goto(tournament.id);

		await expect(brackets.locators.showResultsButton).toBeVisible();

		await expect(brackets.locators.censoredTeamNames.first()).toBeVisible();

		await brackets.locators.showResultsButton.click();

		await expect(brackets.locators.hideResultsButton).toBeVisible();
		await isNotVisible(brackets.locators.censoredTeamNames);

		// the sessionStorage reveal carries over to the results page
		const results = new TournamentResultsPage(page);
		await results.goto(tournament.id);
		await expect(results.locators.resultTeamNames.first()).toBeVisible();
	});

	test("results page is censored and can be revealed", async ({
		page,
		factories,
	}) => {
		const tournament = await createFinalizedTournament(factories);

		await impersonate(page);
		const settings = new SettingsPage(page);
		await settings.enableSpoilerFreeMode();

		const results = new TournamentResultsPage(page);
		await results.goto(tournament.id);

		await expect(results.locators.showResultsButton).toBeVisible();
		await isNotVisible(results.locators.resultTeamNames);

		await results.locators.showResultsButton.click();
		await expect(results.locators.resultTeamNames.first()).toBeVisible();
	});
});

const TEAM_COUNT = 4;

async function createFinalizedTournament(factories: Factories) {
	return factories.TournamentFactory.createPlayed(
		{ authorId: ADMIN_ID },
		{
			teamRosters: await createRosters(factories, { teamCount: TEAM_COUNT }),
			playedOut: "all",
		},
	);
}

test.describe("Custom chat stickers and emotes", () => {
	test("a supporter uploads, renames and deletes a sticker", async ({
		page,
		factories,
	}) => {
		await factories.UserFactory.grant(NZAP_TEST_ID, { patronTier: 2 });

		await impersonate(page, NZAP_TEST_ID);
		const settings = new SettingsPage(page);
		await settings.goto("chat");

		await settings.uploadSticker({ filePath: TEST_IMAGE_PATH, name: "Booyah" });
		await expect(settings.locators.customStickers).toHaveCount(1);
		await expect(settings.locators.customStickers).toContainText("Booyah");

		await settings.renameCustomImage({ from: "Booyah", to: "GG" });
		await expect(settings.locators.customStickers).toContainText("GG");

		await settings.deleteCustomImage("GG");
		await expect(settings.locators.customStickers).toHaveCount(0);
	});

	test("a user who isn't a supporter is shown the perk instead of the upload", async ({
		page,
	}) => {
		await impersonate(page, NZAP_TEST_ID);
		const settings = new SettingsPage(page);
		await settings.goto("chat");

		await expect(settings.locators.stickerSupporterOnlyText).toBeVisible();
		await isNotVisible(settings.locators.stickerFileInput);
		await isNotVisible(settings.locators.emoteFileInput);
	});

	test("a supporter uploads, renames and deletes an emote", async ({
		page,
		factories,
	}) => {
		await factories.UserFactory.grant(NZAP_TEST_ID, { patronTier: 2 });

		await impersonate(page, NZAP_TEST_ID);
		const settings = new SettingsPage(page);
		await settings.goto("chat");

		await settings.uploadEmote({ filePath: TEST_IMAGE_PATH, name: "Booyah" });
		await expect(settings.locators.customEmotes).toHaveCount(1);
		await expect(settings.locators.customEmotes).toContainText(":booyah:");
		await expect(settings.locators.customStickers).toHaveCount(0);

		await settings.renameCustomImage({ from: "booyah", to: "gg" });
		await expect(settings.locators.customEmotes).toContainText(":gg:");

		await settings.deleteCustomImage("gg");
		await expect(settings.locators.customEmotes).toHaveCount(0);
	});
});
