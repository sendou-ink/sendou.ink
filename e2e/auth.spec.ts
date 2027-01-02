import { NZAP_TEST_ID } from "~/db/seed/constants";
import { NOTIFICATIONS_URL } from "~/utils/urls";
import {
	expect,
	expectNoErrorPage,
	impersonate,
	isNotVisible,
	navigate,
	test,
	waitForServerFunctionResponse,
} from "./helpers/playwright";
import { AdminActionsPage } from "./pages/admin/admin-actions-page";
import { DiscordAuthorizeInterceptor } from "./pages/auth/discord-authorize";
import { LogInLinkPage } from "./pages/auth/log-in-link-page";
import { FrontPage } from "./pages/front-page/front-page";
import { ErrorPage } from "./pages/layout/error-page";
import { SideNav } from "./pages/layout/side-nav";
import { SettingsPage } from "./pages/settings/settings-page";

const SESSION_COOKIE_NAME = "__session";
const FLASH_TOAST_COOKIE_NAME = "flash_toast";
const KEEPER = { defaultName: "KeeperUser" };
const LEAVER = { defaultName: "LeaverUser" };

test.describe("Auth", () => {
	test("logs in via a log in link and logs out from the settings page", async ({
		page,
		factories,
	}) => {
		const logInLink = await factories.LogInLinkFactory.create({
			userId: NZAP_TEST_ID,
		});

		const logInLinkPage = new LogInLinkPage(page);
		const sideNav = new SideNav(page);

		await logInLinkPage.goto(logInLink.code);
		await expect(page).toHaveURL("/");
		await expect(sideNav.locators.footerUsername).toHaveText("N-ZAP");
		await isNotVisible(sideNav.locators.logInButton);

		const settings = new SettingsPage(page);
		await settings.goto();
		await settings.logOut();

		await expect(sideNav.locators.logInButton).toBeVisible();
		await isNotVisible(sideNav.locators.footerUsername);

		const errorPage = new ErrorPage(page);

		await navigate({ page, url: NOTIFICATIONS_URL });
		await expect(errorPage.heading("Authentication required")).toBeVisible();

		// the first log in consumed the single use link
		const reusedLink = await logInLinkPage.fetchResponse(logInLink.code);
		expect(reusedLink.status).toBe(400);
	});

	test("a session of an account deleted by a migration falls back to logged out", async ({
		page,
		secondUser,
		factories,
	}) => {
		const keeper = await factories.UserFactory.create(KEEPER);
		const leaver = await factories.UserFactory.create(LEAVER);
		const leaverLogInLink = await factories.LogInLinkFactory.create({
			userId: leaver.id,
		});
		const keeperLogInLink = await factories.LogInLinkFactory.create({
			userId: keeper.id,
		});

		const logInLinkPage = new LogInLinkPage(page);
		const sideNav = new SideNav(page);

		await logInLinkPage.goto(leaverLogInLink.code);
		await expect(sideNav.locators.footerUsername).toHaveText(
			LEAVER.defaultName,
		);

		const admin = await secondUser();
		const adminActions = new AdminActionsPage(admin.page);
		await adminActions.goto();
		await adminActions.migrateUser({
			oldUserName: KEEPER.defaultName,
			newUserName: LEAVER.defaultName,
		});

		const sessionCookie = async () =>
			(await page.context().cookies()).find(
				(cookie) => cookie.name === SESSION_COOKIE_NAME,
			);
		const staleCookie = await sessionCookie();
		expect(staleCookie).toBeDefined();

		await navigate({ page, url: "/" });
		await expectNoErrorPage(page);
		await expect(sideNav.locators.logInButton).toBeVisible();
		await isNotVisible(sideNav.locators.footerUsername);
		await expect.poll(sessionCookie).toBeUndefined();

		const errorPage = new ErrorPage(page);
		await navigate({ page, url: NOTIFICATIONS_URL });
		await expect(errorPage.heading("Authentication required")).toBeVisible();

		await page.context().addCookies([staleCookie!]);
		await logInLinkPage.goto(keeperLogInLink.code);
		await expect(sideNav.locators.footerUsername).toHaveText(
			KEEPER.defaultName,
		);
	});

	test("log in button starts the Discord OAuth flow", async ({
		page,
		context,
	}) => {
		const discord = new DiscordAuthorizeInterceptor();
		await discord.install(context);

		const frontPage = new FrontPage(page);
		await frontPage.goto();

		const sideNav = new SideNav(page);
		await sideNav.locators.logInButton.click();

		await discord.waitForCapture();
		expect(discord.authorizeUrl.href).toMatch(
			/discord\.com\/(api\/)?oauth2\/authorize/,
		);
		expect(discord.param("client_id")).toBe("123");
		expect(discord.param("response_type")).toBe("code");
		expect(discord.param("scope")).toContain("identify");
		expect(discord.param("state")).toBeTruthy();
		expect(discord.param("redirect_uri")).toMatch(
			/^http:\/\/localhost:\d+\/auth\/callback$/,
		);
	});

	test("shows the toast of a document redirect once", async ({ page }) => {
		await impersonate(page);

		const settings = new SettingsPage(page);
		await settings.goto("profile");
		await settings.locators.refreshFromDiscordButton.click();

		// toasts render hidden in e2e runs
		await expect(
			settings.locators.refreshWhileImpersonatingToast,
		).toBeAttached();
		await expect(page).toHaveURL("/settings?tab=profile");
		const cookieNames = (await page.context().cookies()).map(
			(cookie) => cookie.name,
		);
		expect(cookieNames).not.toContain(FLASH_TOAST_COOKIE_NAME);

		await settings.goto();
		await expect(settings.locators.pageHeading).toBeVisible();
		await expect(settings.locators.refreshWhileImpersonatingToast).toHaveCount(
			0,
		);
	});

	test("logged-in responses are never publicly cacheable", async ({ page }) => {
		await impersonate(page);

		const staticLookingNotFound = await page.request.get(
			"/cache-deception.css",
		);
		expect(staticLookingNotFound.status()).toBe(404);
		expect(staticLookingNotFound.headers()["cache-control"]).toBe(
			"private, no-cache",
		);

		await new SettingsPage(page).goto();
		const viewerDataResponse = waitForServerFunctionResponse(
			page,
			"ownWeaponPool",
		);
		await new SideNav(page).goHome();
		const viewerData = await viewerDataResponse;
		expect(viewerData.ok()).toBe(true);
		expect(viewerData.headers()["cache-control"]).toBe("no-store");
	});
});
