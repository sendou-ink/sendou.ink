import { subDays } from "date-fns";
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import {
	BUILDS_PAGE_SIZE,
	RECENT_PATCHES,
} from "~/features/builds/builds-constants";
import type { BuildAbilitiesTuple } from "~/modules/in-game-lists/types";
import { expect, impersonate, isNotVisible, test } from "./helpers/playwright";
import { BuildFormPage } from "./pages/builds/build-form-page";
import { BuildStatsPage } from "./pages/builds/build-stats-page";
import { BuildsPage } from "./pages/builds/builds-page";
import { PopularBuildsPage } from "./pages/builds/popular-builds-page";
import { UserBuildsPage } from "./pages/builds/user-builds-page";
import { WeaponBuildsPage } from "./pages/builds/weapon-builds-page";

const SPLATTERSHOT_ID = 40;
const HERO_SHOT_REPLICA_ID = 45;
const SPLOOSH_O_MATIC_ID = 0;

// ISM 19 AP
const ABILITIES_WITH_ISM: BuildAbilitiesTuple = [
	["ISM", "ISM", "ISM", "ISM"],
	["SSU", "SSU", "SSU", "SSU"],
	["RSU", "RSU", "RSU", "RSU"],
];

const ABILITIES_WITHOUT_ISM: BuildAbilitiesTuple = [
	["SSU", "SSU", "SSU", "SSU"],
	["RSU", "RSU", "RSU", "RSU"],
	["QR", "QR", "QR", "QR"],
];

// sorted, the main abilities come in the order QR, SSU, ISM
const UNSORTED_ABILITIES: BuildAbilitiesTuple = [
	["ISM", "SS", "SS", "SS"],
	["SSU", "SS", "SS", "SS"],
	["QR", "SS", "SS", "SS"],
];

// per build: CB 10 AP, ISM 9 AP, SSU 19 AP, RSU 19 AP
const STATS_ABILITIES: BuildAbilitiesTuple = [
	["CB", "ISM", "ISM", "ISM"],
	["SSU", "SSU", "SSU", "SSU"],
	["RSU", "RSU", "RSU", "RSU"],
];

const OTHER_WEAPON_ABILITIES: BuildAbilitiesTuple = [
	["QR", "QR", "QR", "QR"],
	["QSJ", "QSJ", "QSJ", "QSJ"],
	["SS", "SS", "SS", "SS"],
];

test.describe("Builds", () => {
	/**
	 * Builds are added, edited and deleted from their author's builds page. A build lists the weapons it is for, the
	 * first one being its main weapon, and optionally its gear, the modes it is for and a description.
	 */
	test.describe("Adding and editing", () => {
		test("adds a build with its weapons, gear, abilities and modes", async ({
			page,
		}) => {
			await impersonate(page, NZAP_TEST_ID);

			const buildForm = new BuildFormPage(page);
			await buildForm.gotoNew(NZAP_TEST_ID);

			await buildForm.form.selectWeapons("weapons", [
				"Tenta Brella",
				"Splat Brella",
			]);

			await buildForm.selectGear("HEAD", "White Headband");
			await buildForm.selectGear("CLOTHES", "Basic Tee");
			await buildForm.selectGear("SHOES", "Blue Lo-Tops");

			await buildForm.addAbility("ISM", 12);

			await buildForm.form.fill("title", "Test Build");
			await buildForm.form.fill("description", "Test Description");
			await buildForm.form.checkItems("modes", ["TC"]);

			await buildForm.form.submit();

			const userBuilds = new UserBuildsPage(page);
			await expect(userBuilds.locators.changeSortingButton).toBeVisible();

			const firstBuildCard = userBuilds.buildCard(0);

			await expect(firstBuildCard.weaponImage("Tenta Brella")).toBeVisible();
			await expect(firstBuildCard.weaponImage("Splat Brella")).toBeVisible();

			await expect(firstBuildCard.modeImage("Tower Control")).toBeVisible();
			await expect(firstBuildCard.modeImage("Splat Zones")).not.toBeVisible();

			await expect(firstBuildCard.title).toContainText("Test Build");
		});

		test("editing a build changes it in place", async ({ page, factories }) => {
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				title: "Alpha Build",
			});

			await impersonate(page);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			const buildIdBefore = await userBuilds.buildId(0);

			const buildForm = await userBuilds.editBuild(0);
			await buildForm.form.fill("title", "Zulu Build");
			await buildForm.form.submit();

			await expect(userBuilds.locators.buildCards).toHaveCount(1);
			await expect(userBuilds.buildCard(0).title).toContainText("Zulu Build");
			expect(await userBuilds.buildId(0)).toBe(buildIdBefore);
		});

		test("deleting a build removes it from the author's builds", async ({
			page,
			factories,
		}) => {
			const olderBuild = await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				title: "Older Build",
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				title: "Newer Build",
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.backdate(
				olderBuild.id,
				subDays(new Date(), 1),
			);

			await impersonate(page);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			await userBuilds.deleteBuild(0);

			await expect(userBuilds.locators.buildCards).toHaveCount(1);
			await expect(userBuilds.buildCard(0).title).toContainText("Older Build");
		});
	});

	/** A private build is only listed to its author, marked as private, and left out of the weapon pages and their build counts. */
	test.describe("Private builds", () => {
		test("a build made private is only listed to its author", async ({
			page,
			factories,
		}) => {
			// backdating one build makes the newest first order deterministic
			const [olderBuild] = await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.backdate(
				olderBuild.id,
				subDays(new Date(), 1),
			);

			const userBuilds = new UserBuildsPage(page);

			await test.step("Sendou makes their newest build private", async () => {
				await impersonate(page);
				await userBuilds.goto(ADMIN_ID);

				const buildForm = await userBuilds.editBuild(0);
				await buildForm.form.check("isPrivate");
				await buildForm.form.submit();

				await expect(userBuilds.locators.buildCards).toHaveCount(2);
				await expect(userBuilds.buildCard(0).privateIndicator).toBeVisible();
			});

			await test.step("N-ZAP only sees the public one", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await userBuilds.goto(ADMIN_ID);

				await expect(userBuilds.locators.buildCards).toHaveCount(1);
				await expect(userBuilds.buildCard(0).privateIndicator).toHaveCount(0);
			});
		});

		test("a private build is left out of its weapon's builds", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Public Build",
			});
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				isPrivate: 1,
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");

			await expect(weaponBuilds.locators.buildCards).toHaveCount(1);
			await expect(weaponBuilds.buildCard(0).title).toContainText(
				"Public Build",
			);
		});
	});

	/** `/builds` lists every weapon with its count of public builds, an alt skin's builds counted with the weapon it is a skin of. */
	test.describe("Weapons", () => {
		test("lists each weapon with its public build count", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [HERO_SHOT_REPLICA_ID],
			});
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				isPrivate: 1,
			});

			const builds = new BuildsPage(page);
			await builds.goto();

			await expect(builds.weaponLink(SPLATTERSHOT_ID)).toContainText(
				"3 builds",
			);
		});
	});

	/**
	 * A weapon's page lists the public builds of the weapon and its alt skins by author, each author's builds stacked
	 * behind their best ranked one. Authors of a higher plus server tier come first, then, within a tier, those who
	 * have reached the top 500 of X Rank with the weapon, then the most recently updated.
	 */
	test.describe("Weapon builds page", () => {
		test("stacks an author's builds and expands the stack", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await new BuildsPage(page).openWeapon(SPLATTERSHOT_ID);

			await expect(weaponBuilds.locators.buildCards).toHaveCount(2);
			await expect(
				weaponBuilds.locators.expandStackButtons,
			).toHaveAccessibleName("2 more builds");

			await weaponBuilds.expandStack();
			await expect(weaponBuilds.locators.buildCards).toHaveCount(4);

			await weaponBuilds.collapseStack();
			await expect(weaponBuilds.locators.buildCards).toHaveCount(2);
		});

		test("lists an alt skin's builds on the page of the weapon it is a skin of", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				weaponSplIds: [HERO_SHOT_REPLICA_ID],
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");

			await expect(weaponBuilds.locators.buildCards).toHaveCount(1);
			await expect(
				weaponBuilds.buildCard(0).weaponImage("Hero Shot Replica"),
			).toBeVisible();
		});

		test("lists the authors of a higher plus server tier first", async ({
			page,
			factories,
		}) => {
			const plusMember = await factories.UserFactory.create(
				{ defaultName: "Plus member" },
				{ plusTier: 1 },
			);
			const outsider = await factories.UserFactory.create({
				defaultName: "Outsider",
			});
			await factories.BuildFactory.create({
				ownerId: plusMember.id,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Older plus member build",
			});
			await factories.BuildFactory.create({
				ownerId: outsider.id,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Newer outsider build",
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");

			await expect(weaponBuilds.buildCard(0).title).toContainText(
				"Older plus member build",
			);
			await expect(weaponBuilds.buildCard(1).title).toContainText(
				"Newer outsider build",
			);
		});

		test("lists an author who is top 500 with the weapon first within their tier, crowning the weapon", async ({
			page,
			factories,
		}) => {
			const topPlayer = await factories.UserFactory.create({
				defaultName: "Top player",
			});
			const otherPlayer = await factories.UserFactory.create({
				defaultName: "Other player",
			});
			await factories.XRankPlacementFactory.create({
				playerUserId: topPlayer.id,
				weaponSplId: SPLATTERSHOT_ID,
			});
			await factories.BuildFactory.create({
				ownerId: topPlayer.id,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Older top 500 build",
			});
			await factories.BuildFactory.create({
				ownerId: otherPlayer.id,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Newer build",
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");

			await expect(weaponBuilds.buildCard(0).title).toContainText(
				"Older top 500 build",
			);
			await expect(weaponBuilds.buildCard(0).top500Crown).toBeVisible();
			await expect(weaponBuilds.buildCard(1).top500Crown).toHaveCount(0);
		});
	});

	/**
	 * The weapon and user builds pages filter by ability (has, doesn't have, or at least or at most an amount of
	 * ability points, counted like the build analyzer does), by mode and by the patch a build was last updated since.
	 * Every filter has to hold. A user's page also filters by weapon and, for the author, by visibility. The filters
	 * are for logged in users, logged out ones only get the builds.
	 */
	test.describe("Filtering", () => {
		test("logged out users get the builds without filters", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");

			await expect(weaponBuilds.locators.buildCards).toHaveCount(1);
			await expect(weaponBuilds.filters.modeOptions).toHaveCount(0);
		});

		test("filters by having or not having an ability", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: ABILITIES_WITH_ISM,
			});
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: ABILITIES_WITHOUT_ISM,
			});

			await impersonate(page, NZAP_TEST_ID);

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");
			await weaponBuilds.expandBuildStacks();

			await weaponBuilds.filters.toggleAbility("Ink Saver (Main)");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(3);

			await weaponBuilds.filters.setAbilityCondition("HAS_NOT");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(2);

			await weaponBuilds.filters.toggleAbility("Ink Saver (Main)");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(5);
		});

		test("filters by the ability points of an ability", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: ABILITIES_WITH_ISM,
			});
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: ABILITIES_WITHOUT_ISM,
			});

			await impersonate(page, NZAP_TEST_ID);

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");
			await weaponBuilds.expandBuildStacks();
			await weaponBuilds.filters.toggleAbility("Ink Saver (Main)");

			await weaponBuilds.filters.setAbilityCondition("AT_LEAST");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(3);

			await weaponBuilds.filters.setAbilityCondition("AT_MOST");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(2);

			// the builds with Ink Saver (Main) have 19 AP of it
			await weaponBuilds.filters.setAbilityPoints(19);
			await expect(weaponBuilds.locators.buildCards).toHaveCount(5);
		});

		test("filters by mode", async ({ page, factories }) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				modes: ["TC"],
			});
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				modes: ["SZ"],
			});

			await impersonate(page, NZAP_TEST_ID);

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");
			await weaponBuilds.expandBuildStacks();

			await weaponBuilds.filters.choose("Tower Control");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(3);
			await expect(weaponBuilds.modeBadge("TC")).toHaveCount(3);

			await weaponBuilds.filters.choose("Any mode");
			await expect(weaponBuilds.locators.buildCards).toHaveCount(5);
		});

		test("filters by the patch builds were last updated since", async ({
			page,
			factories,
		}) => {
			const [olderBuild] = await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.backdate(
				olderBuild.id,
				subDays(new Date(RECENT_PATCHES[0].date), 1),
			);

			await impersonate(page, NZAP_TEST_ID);

			const weaponBuilds = new WeaponBuildsPage(page);
			await weaponBuilds.goto("splattershot");
			await weaponBuilds.expandBuildStacks();
			await expect(weaponBuilds.locators.buildCards).toHaveCount(2);

			await weaponBuilds.filters.choose(
				new RegExp(`^Patch ${RECENT_PATCHES[0].patch}`),
			);
			await expect(weaponBuilds.locators.buildCards).toHaveCount(1);
		});

		test("filters a user's builds by weapon", async ({ page, factories }) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
			});
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLOOSH_O_MATIC_ID],
			});

			await impersonate(page, NZAP_TEST_ID);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			await expect(userBuilds.locators.buildCards).toHaveCount(5);

			await userBuilds.filters.choose(/^Sploosh-o-matic/);
			await expect(userBuilds.locators.buildCards).toHaveCount(2);

			await userBuilds.filters.choose(/^Any weapon/);
			await expect(userBuilds.locators.buildCards).toHaveCount(5);
		});

		test("filters a user's builds by ability", async ({ page, factories }) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				abilities: ABILITIES_WITH_ISM,
			});
			await factories.BuildFactory.createMany(2, {
				ownerId: ADMIN_ID,
				abilities: ABILITIES_WITHOUT_ISM,
			});

			await impersonate(page, NZAP_TEST_ID);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);

			await userBuilds.filters.toggleAbility("Ink Saver (Main)");
			await expect(userBuilds.locators.buildCards).toHaveCount(3);
		});

		test("the author filters their builds by visibility", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(2, { ownerId: ADMIN_ID });
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				isPrivate: 1,
			});

			await impersonate(page);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			await expect(userBuilds.locators.buildCards).toHaveCount(3);

			await userBuilds.filters.choose(/^Private/);
			await expect(userBuilds.locators.buildCards).toHaveCount(1);

			await userBuilds.filters.choose(/^Public/);
			await expect(userBuilds.locators.buildCards).toHaveCount(2);
		});
	});

	/**
	 * A user's builds page lists all of their builds, in the order the author has chosen (by default the weapons of
	 * their weapon pool first, then the newest). Abilities show sorted into a common order everywhere, except to the
	 * author on their own page and to users who turned it off in their settings.
	 */
	test.describe("User's builds page", () => {
		test("paginates a user's builds", async ({ page, factories }) => {
			await factories.BuildFactory.createMany(BUILDS_PAGE_SIZE + 1, {
				ownerId: ADMIN_ID,
			});

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			await expect(userBuilds.locators.buildCards).toHaveCount(
				BUILDS_PAGE_SIZE,
			);

			await userBuilds.nextPage();
			await expect(userBuilds.locators.buildCards).toHaveCount(1);
		});

		test("the author chooses the order of their builds", async ({
			page,
			factories,
		}) => {
			const olderBuild = await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Alpha Build",
			});
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				title: "Zulu Build",
			});
			await factories.BuildFactory.backdate(
				olderBuild.id,
				subDays(new Date(), 1),
			);

			await impersonate(page);

			const userBuilds = new UserBuildsPage(page);
			await userBuilds.goto(ADMIN_ID);
			await expect(userBuilds.buildCard(0).title).toContainText("Zulu Build");

			await userBuilds.changeSortingTo("ALPHABETICAL_TITLE");

			await expect(userBuilds.buildCard(0).title).toContainText("Alpha Build");
			await expect(userBuilds.buildCard(1).title).toContainText("Zulu Build");
		});

		test("shows abilities sorted, except to their author and to users who turned it off", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.create({
				ownerId: ADMIN_ID,
				abilities: UNSORTED_ABILITIES,
			});
			const sortingDisabler = await factories.UserFactory.create(
				{ defaultName: "Sorting disabler" },
				{ preferences: { disableBuildAbilitySorting: true } },
			);

			const userBuilds = new UserBuildsPage(page);
			const build = userBuilds.buildCard(0);

			await test.step("Sendou sees their build as they arranged it", async () => {
				await impersonate(page);
				await userBuilds.goto(ADMIN_ID);

				await expect(build.abilities.first()).toHaveAttribute(
					"data-testid",
					"ISM-ability",
				);
			});

			await test.step("N-ZAP sees it sorted", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await userBuilds.goto(ADMIN_ID);

				await expect(build.abilities.first()).toHaveAttribute(
					"data-testid",
					"QR-ability",
				);
			});

			await test.step("A user who turned sorting off sees it as arranged", async () => {
				await impersonate(page, sortingDisabler.id);
				await userBuilds.goto(ADMIN_ID);

				await expect(build.abilities.first()).toHaveAttribute(
					"data-testid",
					"ISM-ability",
				);
			});
		});
	});

	test.describe("Ability stats and popular builds", () => {
		test("aggregates builds into ability stats and popular builds", async ({
			page,
			factories,
		}) => {
			await factories.BuildFactory.createMany(3, {
				ownerId: ADMIN_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: STATS_ABILITIES,
			});
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [SPLATTERSHOT_ID],
				abilities: STATS_ABILITIES,
			});
			// a build for another weapon so site-wide stats differ from the weapon's
			await factories.BuildFactory.create({
				ownerId: NZAP_TEST_ID,
				weaponSplIds: [10],
				abilities: OTHER_WEAPON_ABILITIES,
			});

			const weaponBuilds = new WeaponBuildsPage(page);
			await new BuildsPage(page).openWeapon(SPLATTERSHOT_ID);
			await weaponBuilds.expandBuildStacks();
			await expect(weaponBuilds.locators.buildCards).toHaveCount(4);

			await weaponBuilds.openAbilityStats();

			const buildStats = new BuildStatsPage(page);
			await expect(buildStats.buildsCount(4)).toBeVisible();
			// SSU and RSU weapon averages
			await expect(buildStats.apAverage(19)).toHaveCount(2);
			// ISM weapon average
			await expect(buildStats.apAverage(9)).toHaveCount(1);
			// CB is in every Splattershot build but in 4 of the 5 builds site-wide
			await expect(
				buildStats.mainOnlyAbilityPercentages({
					abilityName: "Comeback",
					weaponPercentage: 100,
					allPercentage: 80,
				}),
			).toBeVisible();

			const popularBuilds = new PopularBuildsPage(page);
			await popularBuilds.goto("splattershot");

			// admin's identical builds count once, N-ZAP's brings it to 2 players
			await expect(popularBuilds.placement(1)).toBeVisible();
			await expect(popularBuilds.playersCount(2)).toBeVisible();
			await expect(
				popularBuilds.buildAbility({ rank: 1, ability: "CB" }),
			).toHaveCount(1);
			// 19 AP = one main and three subs
			await expect(
				popularBuilds.buildAbility({ rank: 1, ability: "SSU" }),
			).toHaveCount(4);
			await expect(
				popularBuilds.buildAbility({ rank: 1, ability: "RSU" }),
			).toHaveCount(4);
			await expect(
				popularBuilds.buildAbility({ rank: 1, ability: "ISM" }),
			).toHaveCount(3);
			await isNotVisible(popularBuilds.placement(2));
		});
	});
});
