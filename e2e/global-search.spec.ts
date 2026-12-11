import type { Page } from "@playwright/test";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { userPage } from "~/utils/urls";
import { expect, impersonate, navigate, test } from "./helpers/playwright";
import { WeaponBuildsPage } from "./pages/builds/weapon-builds-page";
import { OrganizationPage } from "./pages/org/organization-page";
import { GlobalSearchDialog } from "./pages/search/global-search-dialog";
import { UserPage } from "./pages/user/user-page";

const ORGANIZATION_NAME = "Sendou.ink";

test.describe("Global search", () => {
	test("searches for users and organizations", async ({ page, factories }) => {
		const org = await factories.TournamentOrganizationFactory.create({
			ownerId: ADMIN_ID,
			name: ORGANIZATION_NAME,
		});

		await impersonate(page);
		await navigate({ page, url: "/" });

		const search = new GlobalSearchDialog(page);

		await search.open();
		await search.selectType("users");
		await search.search("sendou");
		await search.selectOption("Sendou");
		await expect(page).toHaveURL(userPage({ id: ADMIN_ID }));
		await expect(new UserPage(page).usernameHeading("Sendou")).toBeVisible();

		await search.open();
		await search.selectType("organizations");
		await search.search("sendou");
		await search.selectOption(ORGANIZATION_NAME);
		await expect(page).toHaveURL(
			tournamentOrganizationPage({ organizationSlug: org.slug }),
		);
		await expect(
			new OrganizationPage(page).name(ORGANIZATION_NAME),
		).toBeVisible();
	});

	test("searches every type at once unless one is selected", async ({
		page,
		factories,
	}) => {
		await factories.TournamentOrganizationFactory.create({
			ownerId: ADMIN_ID,
			name: ORGANIZATION_NAME,
		});

		await impersonate(page);
		await navigate({ page, url: "/" });

		const search = new GlobalSearchDialog(page);

		await search.open();
		await search.search("sendou");
		await expect(search.option("Sendou")).toBeVisible();
		await expect(search.option(ORGANIZATION_NAME)).toBeVisible();

		await search.locators.input.press("ArrowDown");
		await expect(search.locators.firstOption).toBeFocused();
		await page.keyboard.press("ArrowUp");
		await expect(search.locators.input).toBeFocused();

		await search.selectType("users");
		await expect(search.option(ORGANIZATION_NAME)).not.toBeVisible();
		await expect(search.option("Sendou")).toBeVisible();

		// clicking the selected type deselects it
		await search.selectType("users");
		await expect(search.option(ORGANIZATION_NAME)).toBeVisible();

		await search.selectType("organizations");
		await expect(search.option("Sendou")).not.toBeVisible();
		await search.locators.input.clear();
		await search.locators.input.press("Backspace");
		await search.search("sendou");
		await expect(search.option("Sendou")).toBeVisible();
		await expect(search.option(ORGANIZATION_NAME)).toBeVisible();

		await search.search("splattershot");
		await search.selectOption("Splattershot");
		await search.selectOption("Builds");
		await expect(page).toHaveURL(/\/builds\/splattershot/);
	});

	test("keeps the search open on the picked result until its page loads", async ({
		page,
	}) => {
		await impersonate(page);
		await navigate({ page, url: "/" });

		const search = new GlobalSearchDialog(page);

		await search.open();
		await search.selectType("users");
		await search.search("sendou");
		await expect(search.option("Sendou")).toBeVisible();

		const releasePageData = await holdPageData(page);
		await search.selectOption("Sendou");
		await expect(search.option("Sendou")).toHaveAttribute("aria-busy", "true");
		await expect(search.locators.input).not.toBeEditable();

		releasePageData();
		await expect(page).toHaveURL(userPage({ id: ADMIN_ID }));
		await expect(search.locators.dialog).not.toBeVisible();
	});

	test("closing the search while the picked page loads still opens it", async ({
		page,
	}) => {
		await impersonate(page);
		await navigate({ page, url: "/" });

		const search = new GlobalSearchDialog(page);

		await search.open();
		await search.selectType("users");
		await search.search("sendou");
		await expect(search.option("Sendou")).toBeVisible();

		const releasePageData = await holdPageData(page);
		await search.selectOption("Sendou");
		await page.keyboard.press("Escape");
		await expect(search.locators.dialog).not.toBeVisible();
		// with the search closed, the site's bar shows the page is still loading
		await expect(search.locators.siteLoadingBar).toBeVisible();

		releasePageData();
		await expect(page).toHaveURL(userPage({ id: ADMIN_ID }));
	});

	test("searches for weapons", async ({ page }) => {
		await impersonate(page);
		await navigate({ page, url: "/" });

		const search = new GlobalSearchDialog(page);

		// opened without the search param, which navigating away would clear anyway
		await search.openWithShortcut();
		await search.selectType("weapons");
		await search.search("splattershot");
		await search.selectOption("Splattershot");
		await search.selectOption("Builds");
		await expect(page).toHaveURL(/\/builds\/splattershot/);
		await expect(
			new WeaponBuildsPage(page).locators.abilityStatsTab,
		).toBeVisible();
		await expect(search.locators.dialog).not.toBeVisible();
	});
});

/** Holds back loader requests, the search's own included, until the returned function is called. */
async function holdPageData(page: Page) {
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	// React Router's `.data` requests, the Solid build's server function reads
	await page.route(
		(url) =>
			url.pathname.endsWith(".data") ||
			url.pathname.startsWith("/_server/data/"),
		async (route) => {
			await released;
			await route.continue();
		},
	);

	return release;
}
