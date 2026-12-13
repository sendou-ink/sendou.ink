import { describe, expect, test } from "vitest";
import type { FriendActivityType } from "~/features/friends/friends-constants";
import type { PresenceStatus } from "~/features/presence/presence-types";
import { orderSidebarFriends } from "./sidebar.server";

describe("orderSidebarFriends", () => {
	test("ranks pinned active, active, pinned idle and idle in that order", () => {
		const ordered = orderSidebarFriends([
			entry("idle"),
			entry("pinnedIdle", { isPinned: true }),
			entry("active", { activityType: "SENDOUQ_MATCH" }),
			entry("pinnedActive", {
				isPinned: true,
				activityType: "SENDOUQ_MATCH",
			}),
		]);

		expect(idsOf(ordered)).toEqual([
			"pinnedActive",
			"active",
			"pinnedIdle",
			"idle",
		]);
	});

	test("keeps the activity quotas in order within a section", () => {
		const ordered = orderSidebarFriends([
			entry("q1", { activityType: "SENDOUQ" }),
			entry("q2", { activityType: "SENDOUQ" }),
			entry("q3", { activityType: "SENDOUQ" }),
			entry("sub1", { activityType: "TOURNAMENT_SUB" }),
			entry("sub2", { activityType: "TOURNAMENT_SUB" }),
			entry("sub3", { activityType: "TOURNAMENT_SUB" }),
			entry("match", { activityType: "SENDOUQ_MATCH" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"q1",
			"q2",
			"sub1",
			"sub2",
			"q3",
			"sub3",
			"match",
		]);
	});

	test("pinning a friend does not disturb the quota order of the rest", () => {
		const ordered = orderSidebarFriends([
			entry("q1", { activityType: "SENDOUQ" }),
			entry("q2", { activityType: "SENDOUQ" }),
			entry("q3", { activityType: "SENDOUQ", isPinned: true }),
			entry("sub1", { activityType: "TOURNAMENT_SUB" }),
		]);

		expect(idsOf(ordered)).toEqual(["q3", "q1", "q2", "sub1"]);
	});

	test("ranks a full group looking for a match with the matches, after the joinable activities", () => {
		const ordered = orderSidebarFriends([
			entry("idle"),
			entry("looking", { activityType: "SENDOUQ_LOOKING" }),
			entry("match", { activityType: "SENDOUQ_MATCH" }),
			entry("lobby", { activityType: "LOBBY" }),
		]);

		expect(idsOf(ordered)).toEqual(["lobby", "looking", "match", "idle"]);
	});

	test("ranks a friend playing in a full lobby with the matches, after the joinable lobby", () => {
		const ordered = orderSidebarFriends([
			entry("idle"),
			entry("playing", { activityType: "LOBBY_PLAYING" }),
			entry("match", { activityType: "SENDOUQ_MATCH" }),
			entry("lobby", { activityType: "LOBBY" }),
		]);

		expect(idsOf(ordered)).toEqual(["lobby", "playing", "match", "idle"]);
	});

	test("keeps every friend, however many there are", () => {
		const ordered = orderSidebarFriends([
			...Array.from({ length: 12 }, (_, i) => entry(`idle${i}`)),
			entry("pinned", { isPinned: true }),
		]);

		expect(ordered).toHaveLength(13);
		expect(idsOf(ordered)[0]).toBe("pinned");
	});

	test("places friends before team members sharing their activity", () => {
		const ordered = orderSidebarFriends([
			entry("teamMember", {
				isFriend: false,
				activityType: "SENDOUQ_MATCH",
			}),
			entry("friend", { activityType: "SENDOUQ_MATCH" }),
		]);

		expect(idsOf(ordered)).toEqual(["friend", "teamMember"]);
	});

	test("ranks an active team member above an idle friend", () => {
		const ordered = orderSidebarFriends([
			entry("idleFriend"),
			entry("activeTeamMember", {
				isFriend: false,
				activityType: "SENDOUQ",
			}),
		]);

		expect(idsOf(ordered)).toEqual(["activeTeamMember", "idleFriend"]);
	});

	test("ranks friends without activity by status, under the active ones", () => {
		const ordered = orderSidebarFriends([
			entry("offline"),
			entry("idle", { presence: "IDLE" }),
			entry("online", { presence: "ONLINE" }),
			entry("freeToPlay", { presence: "FREE_TO_PLAY" }),
			entry("streaming", { presence: "STREAMING" }),
			entry("active", { activityType: "SENDOUQ_MATCH" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"active",
			"streaming",
			"freeToPlay",
			"online",
			"idle",
			"offline",
		]);
	});

	test("keeps an offline pinned friend above an online unpinned one", () => {
		const ordered = orderSidebarFriends([
			entry("online", { presence: "ONLINE" }),
			entry("pinnedOffline", { isPinned: true }),
		]);

		expect(idsOf(ordered)).toEqual(["pinnedOffline", "online"]);
	});

	test("ranks an online team member above an offline friend", () => {
		const ordered = orderSidebarFriends([
			entry("offlineFriend"),
			entry("onlineTeamMember", { isFriend: false, presence: "ONLINE" }),
		]);

		expect(idsOf(ordered)).toEqual(["onlineTeamMember", "offlineFriend"]);
	});
});

function entry(
	id: string,
	{
		isFriend = true,
		isPinned = false,
		activityType = null,
		presence = "OFFLINE",
	}: {
		isFriend?: boolean;
		isPinned?: boolean;
		activityType?: FriendActivityType | null;
		presence?: PresenceStatus;
	} = {},
) {
	return { id, isFriend, isPinned, activityType, presence };
}

function idsOf(entries: Array<{ id: string }>) {
	return entries.map(({ id }) => id);
}
