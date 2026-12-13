import { NZAP_TEST_ID } from "~/db/seed/constants";
import { PRESENCE } from "~/features/presence/presence-constants";
import { expect, impersonate, navigate, test } from "./helpers/playwright";
import { befriend, createNamedUsers } from "./helpers/sidebar";
import { FriendsPage } from "./pages/friends/friends-page";
import { OwnPresencePopover } from "./pages/layout/own-presence-popover";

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
});
