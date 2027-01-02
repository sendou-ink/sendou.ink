import { describe, expect, test } from "vitest";
import type { PresenceStatus } from "~/features/presence/presence-types";
import type { FriendActivityType } from "../friends-constants";
import * as FriendOrder from "./FriendOrder";

describe("FriendOrder.sectionSortValue", () => {
	test.each([
		{
			why: "pinned, streaming",
			isPinned: true,
			presence: "STREAMING",
			expected: 0,
		},
		{
			why: "pinned, free to play",
			isPinned: true,
			presence: "FREE_TO_PLAY",
			expected: 1,
		},
		{ why: "pinned, online", isPinned: true, presence: "ONLINE", expected: 2 },
		{ why: "pinned, idle", isPinned: true, presence: "IDLE", expected: 3 },
		{
			why: "pinned, offline",
			isPinned: true,
			presence: "OFFLINE",
			expected: 4,
		},
		{
			why: "unpinned, streaming",
			isPinned: false,
			presence: "STREAMING",
			expected: 5,
		},
		{
			why: "unpinned, free to play",
			isPinned: false,
			presence: "FREE_TO_PLAY",
			expected: 6,
		},
		{
			why: "unpinned, online",
			isPinned: false,
			presence: "ONLINE",
			expected: 7,
		},
		{ why: "unpinned, idle", isPinned: false, presence: "IDLE", expected: 8 },
		{
			why: "unpinned, offline",
			isPinned: false,
			presence: "OFFLINE",
			expected: 9,
		},
	] as const)("$why sorts as $expected", ({ isPinned, presence, expected }) => {
		expect(FriendOrder.sectionSortValue({ isPinned, presence })).toBe(expected);
	});
});

describe("FriendOrder.activitySortValue", () => {
	test.each([
		{ activityType: "SENDOUQ", expected: 4 },
		{ activityType: "LOBBY", expected: 4 },
		{ activityType: "TOURNAMENT_SUB", expected: 3 },
		{ activityType: "LOBBY_UPCOMING", expected: 3 },
		{ activityType: "SENDOUQ_MATCH", expected: 2 },
		{ activityType: "SENDOUQ_LOOKING", expected: 2 },
		{ activityType: "LOBBY_PLAYING", expected: 2 },
		{ activityType: "TOURNAMENT_MATCH", expected: 2 },
		{ activityType: "TOURNAMENT_WAITING", expected: 2 },
		{ activityType: null, expected: 0 },
	] as const)(
		"$activityType sorts as $expected",
		({ activityType, expected }) => {
			expect(FriendOrder.activitySortValue(activityType)).toBe(expected);
		},
	);
});

describe("FriendOrder.sidebar", () => {
	test("ranks pinned friends first, each group by status before activity", () => {
		const ordered = FriendOrder.sidebar([
			entry("offlineInQueue", { activityType: "SENDOUQ" }),
			entry("onlineIdle", { presence: "ONLINE" }),
			entry("pinnedOfflineInMatch", {
				isPinned: true,
				activityType: "SENDOUQ_MATCH",
			}),
			entry("pinnedOnline", { isPinned: true, presence: "ONLINE" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"pinnedOnline",
			"pinnedOfflineInMatch",
			"onlineIdle",
			"offlineInQueue",
		]);
	});

	test("ranks an online friend doing nothing above an offline one in SendouQ", () => {
		const ordered = FriendOrder.sidebar([
			entry("offlineInQueue", { activityType: "SENDOUQ" }),
			entry("onlineIdle", { presence: "ONLINE" }),
		]);

		expect(idsOf(ordered)).toEqual(["onlineIdle", "offlineInQueue"]);
	});

	test("keeps an offline pinned friend above a streaming unpinned one", () => {
		const ordered = FriendOrder.sidebar([
			entry("streaming", { presence: "STREAMING" }),
			entry("pinnedOffline", { isPinned: true }),
		]);

		expect(idsOf(ordered)).toEqual(["pinnedOffline", "streaming"]);
	});

	test("ranks by status: streaming, free to play, online, idle, offline", () => {
		const ordered = FriendOrder.sidebar([
			entry("offline", { activityType: "SENDOUQ_MATCH" }),
			entry("idle", { presence: "IDLE" }),
			entry("online", { presence: "ONLINE" }),
			entry("freeToPlay", { presence: "FREE_TO_PLAY" }),
			entry("streaming", { presence: "STREAMING" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"streaming",
			"freeToPlay",
			"online",
			"idle",
			"offline",
		]);
	});

	test("ranks active friends above idle ones sharing their status", () => {
		const ordered = FriendOrder.sidebar([
			entry("idle"),
			entry("active", { activityType: "SENDOUQ_MATCH" }),
		]);

		expect(idsOf(ordered)).toEqual(["active", "idle"]);
	});

	test("keeps the activity quotas in order within a section", () => {
		const ordered = FriendOrder.sidebar([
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
		const ordered = FriendOrder.sidebar([
			entry("q1", { activityType: "SENDOUQ" }),
			entry("q2", { activityType: "SENDOUQ" }),
			entry("q3", { activityType: "SENDOUQ", isPinned: true }),
			entry("sub1", { activityType: "TOURNAMENT_SUB" }),
		]);

		expect(idsOf(ordered)).toEqual(["q3", "q1", "q2", "sub1"]);
	});

	test("ranks a full group looking for a match with the matches, after the joinable activities", () => {
		const ordered = FriendOrder.sidebar([
			entry("idle"),
			entry("looking", { activityType: "SENDOUQ_LOOKING" }),
			entry("match", { activityType: "SENDOUQ_MATCH" }),
			entry("lobby", { activityType: "LOBBY" }),
		]);

		expect(idsOf(ordered)).toEqual(["lobby", "looking", "match", "idle"]);
	});

	test("ranks a friend playing in a full lobby with the matches, after the joinable lobby", () => {
		const ordered = FriendOrder.sidebar([
			entry("idle"),
			entry("playing", { activityType: "LOBBY_PLAYING" }),
			entry("match", { activityType: "SENDOUQ_MATCH" }),
			entry("lobby", { activityType: "LOBBY" }),
		]);

		expect(idsOf(ordered)).toEqual(["lobby", "playing", "match", "idle"]);
	});

	test("keeps every friend, however many there are", () => {
		const ordered = FriendOrder.sidebar([
			...Array.from({ length: 12 }, (_, i) => entry(`idle${i}`)),
			entry("pinned", { isPinned: true }),
		]);

		expect(ordered).toHaveLength(13);
		expect(idsOf(ordered)[0]).toBe("pinned");
	});

	test("places friends before team members sharing their activity", () => {
		const ordered = FriendOrder.sidebar([
			entry("teamMember", {
				isFriend: false,
				activityType: "SENDOUQ_MATCH",
			}),
			entry("friend", { activityType: "SENDOUQ_MATCH" }),
		]);

		expect(idsOf(ordered)).toEqual(["friend", "teamMember"]);
	});

	test("ranks an active team member above an idle friend sharing their status", () => {
		const ordered = FriendOrder.sidebar([
			entry("idleFriend"),
			entry("activeTeamMember", {
				isFriend: false,
				activityType: "SENDOUQ",
			}),
		]);

		expect(idsOf(ordered)).toEqual(["activeTeamMember", "idleFriend"]);
	});

	test("ranks an online team member above an offline friend", () => {
		const ordered = FriendOrder.sidebar([
			entry("offlineFriend"),
			entry("onlineTeamMember", { isFriend: false, presence: "ONLINE" }),
		]);

		expect(idsOf(ordered)).toEqual(["onlineTeamMember", "offlineFriend"]);
	});
});

describe("FriendOrder.friendsPage", () => {
	test("ranks pinned friends first, each group by status before activity", () => {
		const ordered = FriendOrder.friendsPage([
			item("offlineInQueue", { activityType: "SENDOUQ" }),
			item("onlineIdle", { presence: "ONLINE" }),
			item("pinnedOfflineInQueue", { isPinned: true, activityType: "SENDOUQ" }),
			item("pinnedIdle", { isPinned: true, presence: "IDLE" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"pinnedIdle",
			"pinnedOfflineInQueue",
			"onlineIdle",
			"offlineInQueue",
		]);
	});

	test("within a status ranks by activity, then shared schedule, then newest friendship", () => {
		const ordered = FriendOrder.friendsPage([
			item("old", {
				friendshipCreatedAt: Temporal.Now.instant().subtract({ hours: 24 * 2 }),
			}),
			item("new", {
				friendshipCreatedAt: Temporal.Now.instant().subtract({ hours: 24 }),
			}),
			item("scheduled", {
				schedule: {},
				friendshipCreatedAt: Temporal.Now.instant().subtract({ hours: 24 * 3 }),
			}),
			item("match", { activityType: "SENDOUQ_MATCH" }),
			item("queue", { activityType: "SENDOUQ" }),
		]);

		expect(idsOf(ordered)).toEqual([
			"queue",
			"match",
			"scheduled",
			"new",
			"old",
		]);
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

function item(
	id: string,
	{
		isPinned = false,
		activityType = null,
		presence = "OFFLINE",
		schedule = null,
		friendshipCreatedAt = null,
	}: {
		isPinned?: boolean;
		activityType?: FriendActivityType | null;
		presence?: PresenceStatus;
		schedule?: object | null;
		friendshipCreatedAt?: Temporal.Instant | null;
	} = {},
) {
	return {
		id,
		isPinned,
		activityType,
		presence,
		schedule,
		friendshipCreatedAt,
	};
}

function idsOf(entries: Array<{ id: string }>) {
	return entries.map(({ id }) => id);
}
