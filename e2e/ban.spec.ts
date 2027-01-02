import { NZAP_TEST_ID } from "~/db/seed/constants";
import { ADMIN_ID } from "~/features/admin/admin-constants";
import { SUSPENDED_PAGE } from "~/utils/urls";
import { upcomingTime } from "./helpers/calendar-slot";
import type { Factories } from "./helpers/factories";
import { expect, impersonate, navigate, test } from "./helpers/playwright";
import { AdminBanPage } from "./pages/ban/admin-ban-page";
import { SuspendedPage } from "./pages/ban/suspended-page";
import { BuildsPage } from "./pages/builds/builds-page";
import { FrontPage } from "./pages/front-page/front-page";
import { HelpdeskPostPage } from "./pages/helpdesk/helpdesk-post-page";
import { NewHelpdeskPostPage } from "./pages/helpdesk/new-helpdesk-post-page";
import { UserAdminPage } from "./pages/user/user-admin-page";
import { UserEditProfilePage } from "./pages/user/user-edit-profile-page";

const BAN_REASON = "Harassing other players";
const FRIEND_CODE = "0123-4567-8901";
const SPLATTERSHOT_ID = 40;

test.describe("Ban", () => {
	/**
	 * Staff ban a user from the admin page, optionally with a reason and an end date. A banned user is sent
	 * to the suspended page from every page of the site but the helpdesk until the ban ends.
	 */
	test.describe("Banning", () => {
		test("a banned user is sent to the suspended page from every page", async ({
			page,
		}) => {
			const suspended = new SuspendedPage(page);

			await test.step("Sendou bans N-ZAP from the admin page", async () => {
				await impersonate(page, ADMIN_ID);
				const adminBan = new AdminBanPage(page);
				await adminBan.goto();
				await adminBan.banUser("N-ZAP", { reason: BAN_REASON });
			});

			await test.step("N-ZAP sees why they were banned and that the ban has no end", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await navigate({ page, url: "/" });

				await expect(page).toHaveURL(SUSPENDED_PAGE);
				await expect(suspended.locators.heading).toBeVisible();
				await expect(suspended.reason(BAN_REASON)).toBeVisible();
				await expect(suspended.locators.noEndTime).toBeVisible();
			});

			await test.step("N-ZAP can't open any other page", async () => {
				await navigate({ page, url: "/builds" });
				await expect(page).toHaveURL(SUSPENDED_PAGE);

				await navigate({ page, url: "/calendar" });
				await expect(page).toHaveURL(SUSPENDED_PAGE);
			});
		});

		test("a user banned while browsing is sent to the suspended page by the next link", async ({
			page,
			factories,
		}) => {
			await impersonate(page, NZAP_TEST_ID);
			await navigate({ page, url: "/builds" });

			await banNZap(factories, { bannedUntil: null });
			// has the server read the ban, the open page stays as it was
			await impersonate(page, NZAP_TEST_ID);
			await new BuildsPage(page).weaponLink(SPLATTERSHOT_ID).click();

			await expect(page).toHaveURL(SUSPENDED_PAGE);
			await expect(new SuspendedPage(page).locators.heading).toBeVisible();
		});

		test("a ban that has ended no longer suspends the user", async ({
			page,
			factories,
		}) => {
			await banNZap(factories, {
				bannedUntil: Temporal.Now.instant().subtract({ hours: 24 }),
			});

			await impersonate(page, NZAP_TEST_ID);
			await navigate({ page, url: "/" });

			await expect(page).toHaveURL("/");
			await expect(new FrontPage(page).locators.welcomeBanner).toBeVisible();
		});
	});

	/** The suspended page tells a banned user when their ban ends and sends everyone else to the front page. */
	test.describe("Suspended page", () => {
		test("a ban given an end date shows the user when it ends", async ({
			page,
		}) => {
			const noonTomorrow = upcomingTime({ inDays: 1, hour: 12 });

			await impersonate(page, ADMIN_ID);
			const adminBan = new AdminBanPage(page);
			await adminBan.goto();
			await adminBan.banUser("N-ZAP", {
				reason: BAN_REASON,
				expiresAt: noonTomorrow,
			});

			await impersonate(page, NZAP_TEST_ID);
			const suspended = new SuspendedPage(page);
			await suspended.goto();

			await expect(suspended.reason(BAN_REASON)).toBeVisible();
			await expect(suspended.locators.endsAt).toContainText(
				noonTomorrow.toLocaleString("en-US", {
					year: "numeric",
					month: "numeric",
					day: "numeric",
					hour: "numeric",
					minute: "2-digit",
				}),
			);
			await expect(suspended.locators.noEndTime).not.toBeVisible();
		});

		test("a user who isn't banned is sent to the front page", async ({
			page,
		}) => {
			await impersonate(page, NZAP_TEST_ID);
			const suspended = new SuspendedPage(page);
			await suspended.goto();

			await expect(page).toHaveURL("/");
		});
	});

	/** Staff lift a ban from the admin page, letting the user back in right away. */
	test.describe("Unbanning", () => {
		test("an unbanned user can use the site again", async ({
			page,
			factories,
		}) => {
			await banNZap(factories, { bannedUntil: null });

			await test.step("Sendou unbans N-ZAP from the admin page", async () => {
				await impersonate(page, ADMIN_ID);
				const adminBan = new AdminBanPage(page);
				await adminBan.goto();
				await adminBan.unbanUser("N-ZAP");
			});

			await test.step("N-ZAP can open pages again", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await navigate({ page, url: "/builds" });

				await expect(page).toHaveURL("/builds");
				await expect(
					new BuildsPage(page).weaponLink(SPLATTERSHOT_ID),
				).toBeVisible();
			});
		});
	});

	/**
	 * A banned user can still reach the staff on the site helpdesk: filing requests (a ban appeal among them, which
	 * only Sendou answers when staff gave the ban) and talking in their threads, while every other page keeps sending them to the suspended
	 * page. Staff resolving a request with "Resolve & revoke access" takes that away until the ban ends.
	 */
	test.describe("Helpdesk while banned", () => {
		test("a banned user appeals on the helpdesk until staff revoke it", async ({
			page,
			factories,
		}) => {
			await banNZap(factories, { bannedUntil: null });
			const suspended = new SuspendedPage(page);
			const postPage = new HelpdeskPostPage(page);
			let postId = 0;

			await test.step("N-ZAP appeals the ban on the helpdesk", async () => {
				await impersonate(page, NZAP_TEST_ID);
				const newPost = new NewHelpdeskPostPage(page);
				await newPost.goto();
				await newPost.pickCategory("Ban appeal");
				await newPost.banAppealForm.fill("message", "Why was I banned?");
				await newPost.send();

				await expect(postPage.detail.locators.status).toHaveText(
					"Waiting for staff",
				);
				postId = postPage.postId();
				await postPage.detail.reply("I think it is a mistake");
			});

			await test.step("N-ZAP still can't open other pages", async () => {
				await navigate({ page, url: "/builds" });
				await expect(page).toHaveURL(SUSPENDED_PAGE);
			});

			await test.step("Sendou sees the ban, then resolves the appeal and revokes N-ZAP's helpdesk access", async () => {
				await impersonate(page, ADMIN_ID);
				await postPage.goto(postId);
				await expect(postPage.detail.locators.authorBanned).toHaveText(
					"Banned",
				);
				await expect(postPage.detail.fact("Ban reason")).toHaveText(BAN_REASON);
				await expect(postPage.detail.fact("Banned by")).toHaveText("Sendou");
				await expect(postPage.detail.fact("Ban ends")).toHaveText(
					"Never, the ban is permanent",
				);

				await postPage.detail.resolveAndRevokeHelpdesk();
				await expect(postPage.detail.locators.status).toHaveText("Resolved");
				await expect(postPage.detail.locators.authorBanned).toHaveText(
					"Banned, no helpdesk access",
				);
			});

			await test.step("N-ZAP is sent from the helpdesk to the suspended page too", async () => {
				await impersonate(page, NZAP_TEST_ID);
				await postPage.goto(postId);

				await expect(page).toHaveURL(SUSPENDED_PAGE);
				await expect(suspended.locators.heading).toBeVisible();
			});
		});
	});

	/** Every ban and unban made by staff is logged on the user's admin page, with who made it, latest first. */
	test.describe("Ban log", () => {
		test("the user's admin page lists their bans and unbans", async ({
			page,
			factories,
		}) => {
			await banNZap(factories, { bannedUntil: null });

			await impersonate(page, ADMIN_ID);
			const adminBan = new AdminBanPage(page);
			await adminBan.goto();
			await adminBan.unbanUser("N-ZAP");

			const userAdmin = new UserAdminPage(page);
			await userAdmin.goto(NZAP_TEST_ID);

			await expect(userAdmin.locators.banLogEntries).toHaveCount(2);
			const [unban, ban] = [
				userAdmin.locators.banLogEntries.nth(0),
				userAdmin.locators.banLogEntries.nth(1),
			];
			await expect(unban).toContainText("Unbanned");
			await expect(unban).toContainText("By: Sendou");
			await expect(ban).toContainText("Banned");
			await expect(ban).toContainText("No end date set");
			await expect(ban).toContainText(BAN_REASON);
		});
	});

	/**
	 * A friend code can belong to only one account: a user submitting one another account already has is
	 * banned without an end, to be sorted out (e.g. by merging the accounts) by staff. Any staff member answers
	 * their ban appeal, not only Sendou.
	 */
	test.describe("Automatic ban", () => {
		test("submitting a friend code another account already has bans the user", async ({
			page,
			factories,
		}) => {
			await factories.UserFactory.setFriendCode(ADMIN_ID, FRIEND_CODE);
			const postPage = new HelpdeskPostPage(page);
			let postId = 0;

			await test.step("N-ZAP is banned for the friend code", async () => {
				await impersonate(page, NZAP_TEST_ID);
				const editProfile = new UserEditProfilePage(page);
				await editProfile.goto(NZAP_TEST_ID);
				await editProfile.setFriendCode(FRIEND_CODE);

				const suspended = new SuspendedPage(page);
				await expect(page).toHaveURL(SUSPENDED_PAGE);
				await expect(
					suspended.reason(/^Reason: \[automatic ban\]/),
				).toBeVisible();
				await expect(suspended.locators.noEndTime).toBeVisible();
			});

			await test.step("N-ZAP appeals the ban on the helpdesk", async () => {
				const newPost = new NewHelpdeskPostPage(page);
				await newPost.goto();
				await newPost.pickCategory("Ban appeal");
				await newPost.banAppealForm.fill("message", "It is my old account");
				await newPost.send();

				await expect(postPage.detail.locators.status).toHaveText(
					"Waiting for staff",
				);
				postId = postPage.postId();
			});

			await test.step("A staff member answers the appeal", async () => {
				const staff = await factories.UserFactory.createStaff();
				await impersonate(page, staff.id);
				await postPage.goto(postId);

				await expect(postPage.detail.fact("Banned by")).toHaveText(
					"Automatic ban",
				);
				await postPage.detail.reply("Merging the accounts now");
				await postPage.detail.resolve();
				await expect(postPage.detail.locators.status).toHaveText("Resolved");
			});
		});
	});
});

/** N-ZAP banned by Sendou for `BAN_REASON`, `bannedUntil` being `null` for a ban without an end. */
function banNZap(
	factories: Factories,
	{ bannedUntil }: { bannedUntil: Temporal.Instant | null },
) {
	return factories.UserFactory.grant(NZAP_TEST_ID, {
		ban: { bannedUntil, bannedReason: BAN_REASON, bannedByUserId: ADMIN_ID },
	});
}
