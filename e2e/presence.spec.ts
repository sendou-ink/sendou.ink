import { NZAP_TEST_ID } from "~/db/seed/constants";
import { PRESENCE } from "~/features/presence/presence-constants";
import { expect, impersonate, navigate, test } from "./helpers/playwright";
import {
	befriend,
	createNamedUsers,
	expectTopToBottom,
} from "./helpers/sidebar";
import { FriendsPage } from "./pages/friends/friends-page";
import { OwnPresencePopover } from "./pages/layout/own-presence-popover";
import { SideNav } from "./pages/layout/side-nav";

test.describe("Presence", () => {
	test("a friend's status dot goes online when they open the site and offline after they close it", async ({
		page,
		factories,
		secondUser,
	}) => {
		// going offline waits out the grace period and the sweep that notices it ended
		const goingOfflineTimeout =
			PRESENCE.OFFLINE_GRACE_MS + PRESENCE.SWEEP_INTERVAL_MS + 15_000;
		test.setTimeout(goingOfflineTimeout + 60_000);

		const [friend] = await createNamedUsers(factories, ["OnlineFriend"]);
		await befriend(factories, [friend.id]);

		await impersonate(page, NZAP_TEST_ID);
		const friendsPage = new FriendsPage(page);
		await friendsPage.goto();

		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Offline",
		);

		const friendSession = await secondUser(friend.id);
		await navigate({ page: friendSession.page, url: "/" });

		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Online",
		);

		await friendSession.close();

		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Offline",
			{ timeout: goingOfflineTimeout },
		);
	});

	test("a friend picking a status from the sidebar footer shows it to others at once", async ({
		page,
		factories,
		secondUser,
	}) => {
		const [friend] = await createNamedUsers(factories, ["PickingFriend"]);
		await befriend(factories, [friend.id]);

		await impersonate(page, NZAP_TEST_ID);
		const friendsPage = new FriendsPage(page);
		await friendsPage.goto();

		const friendSession = await secondUser(friend.id);
		await navigate({ page: friendSession.page, url: "/" });
		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Online",
		);

		const presencePopover = new OwnPresencePopover(friendSession.page);

		await presencePopover.pick("FREE_TO_PLAY");
		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Free to play",
		);

		await presencePopover.pick("ONLINE");
		await expect(friendsPage.statusDot(friend.id)).toHaveAccessibleName(
			"Online",
		);
	});

	/** Status wins over activity: a friend who is online doing nothing sorts above one offline in SendouQ. */
	test("a friend opening the site moves above an offline one in SendouQ, without a reload", async ({
		page,
		factories,
		secondUser,
	}) => {
		const [queueing, opening] = await createNamedUsers(factories, [
			"OfflineQueuer",
			"OpeningFriend",
		]);
		await befriend(factories, [queueing.id, opening.id]);
		await factories.SQGroupFactory.create({ memberUserIds: [queueing.id] });

		await impersonate(page, NZAP_TEST_ID);
		const friendsPage = new FriendsPage(page);
		const sideNav = new SideNav(page);
		await friendsPage.goto();

		await test.step("Both offline, the friend in SendouQ is listed first", async () => {
			await expectTopToBottom([
				friendsPage.row(queueing.id),
				friendsPage.row(opening.id),
			]);
		});

		const friendSession = await secondUser(opening.id);
		await navigate({ page: friendSession.page, url: "/" });
		await expect(friendsPage.statusDot(opening.id)).toHaveAccessibleName(
			"Online",
		);

		await test.step("The friend who came online moves to the top of the page and the sidebar", async () => {
			await expect(async () => {
				await expectTopToBottom([
					friendsPage.row(opening.id),
					friendsPage.row(queueing.id),
				]);
				await expectTopToBottom([
					sideNav.friend("OpeningFriend").trigger,
					sideNav.friend("OfflineQueuer").trigger,
				]);
			}).toPass();
		});
	});
});
