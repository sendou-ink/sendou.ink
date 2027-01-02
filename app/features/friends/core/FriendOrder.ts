/**
 * Order of the friends lists (sidebar, mobile friends panel and `/friends`): pinned friends on top, then everyone else,
 * each by status (streaming, free to play, online, idle, offline) and within a status by what they are doing. A status
 * wins over an activity: an online friend doing nothing sorts above an offline one in SendouQ. Runs on the client with
 * the live statuses, so the lists reorder as statuses change.
 */
import * as R from "remeda";
import type { PresenceStatus } from "~/features/presence/presence-types";
import {
	type FriendActivityType,
	isInProgressFriendActivity,
} from "../friends-constants";

const PRESENCE_SORT_VALUE: Record<PresenceStatus, number> = {
	STREAMING: 0,
	FREE_TO_PLAY: 1,
	ONLINE: 2,
	IDLE: 3,
	OFFLINE: 4,
};

const SENDOUQ_QUOTA = 2;
const TOURNAMENT_SUB_QUOTA = 2;
const LOBBY_QUOTA = 2;

type SidebarOrderable = {
	/** Mutual friend rather than a team member shown alongside them. */
	isFriend: boolean;
	isPinned: boolean;
	activityType: FriendActivityType | null;
	presence: PresenceStatus;
};

/**
 * Sidebar and mobile friends panel order: by section ({@link sectionSortValue}), and within one the joinable activities
 * taking turns by quota (SendouQ groups, tournament subs, lobbies), then the rest of those, the ones in a match, team
 * members with an activity, friends without one and team members without one.
 */
export function sidebar<T extends SidebarOrderable>(entries: T[]) {
	const friends = entries.filter(({ isFriend }) => isFriend);
	const teamMembers = entries.filter(({ isFriend }) => !isFriend);

	const sendouqFriends = friends.filter(
		({ activityType }) => activityType === "SENDOUQ",
	);
	const tournamentSubFriends = friends.filter(
		({ activityType }) => activityType === "TOURNAMENT_SUB",
	);
	const lobbyFriends = friends.filter(
		({ activityType }) =>
			activityType === "LOBBY" || activityType === "LOBBY_UPCOMING",
	);
	const inMatchFriends = friends.filter(({ activityType }) =>
		isInProgressFriendActivity(activityType),
	);
	const idleFriends = friends.filter(({ activityType }) => !activityType);
	const activeTeamMembers = teamMembers.filter(
		({ activityType }) => activityType,
	);
	const idleTeamMembers = teamMembers.filter(
		({ activityType }) => !activityType,
	);

	const byActivity = [
		...sendouqFriends.slice(0, SENDOUQ_QUOTA),
		...tournamentSubFriends.slice(0, TOURNAMENT_SUB_QUOTA),
		...lobbyFriends.slice(0, LOBBY_QUOTA),
		...sendouqFriends.slice(SENDOUQ_QUOTA),
		...tournamentSubFriends.slice(TOURNAMENT_SUB_QUOTA),
		...lobbyFriends.slice(LOBBY_QUOTA),
		...inMatchFriends,
		...activeTeamMembers,
		...idleFriends,
		...idleTeamMembers,
	];

	return R.sortBy(byActivity, sectionSortValue);
}

type FriendsPageOrderable = {
	isPinned: boolean;
	activityType: FriendActivityType | null;
	presence: PresenceStatus;
	schedule: unknown;
	/** Missing for team members who aren't friends, who then sort after the friends they tie with. */
	friendshipCreatedAt?: Temporal.Instant | null;
};

/**
 * `/friends` order: by section ({@link sectionSortValue}), then by activity ({@link activitySortValue}), then the ones
 * who shared a schedule and then the newest friendships.
 */
export function friendsPage<T extends FriendsPageOrderable>(items: T[]) {
	return R.sortBy(
		items,
		[sectionSortValue, "asc"],
		[(item) => activitySortValue(item.activityType), "desc"],
		[(item) => (item.schedule ? 1 : 0), "desc"],
		[(item) => item.friendshipCreatedAt?.epochMilliseconds ?? 0, "desc"],
	);
}

/**
 * Section of the friends lists: pinned friends first, then the rest, each by status. Lower sorts first.
 * @internal
 */
export function sectionSortValue({
	isPinned,
	presence,
}: {
	isPinned: boolean;
	presence: PresenceStatus;
}) {
	const pinnedOffset = isPinned ? 0 : Object.keys(PRESENCE_SORT_VALUE).length;

	return pinnedOffset + PRESENCE_SORT_VALUE[presence];
}

/**
 * How high an activity sorts on `/friends` within a section, higher first: joinable SendouQ groups and lobbies, then
 * tournament subs and upcoming lobbies, then matches and the like, then no activity.
 * @internal
 */
export function activitySortValue(type: FriendActivityType | null) {
	if (type === "SENDOUQ" || type === "LOBBY") return 4;
	if (type === "TOURNAMENT_SUB" || type === "LOBBY_UPCOMING") return 3;
	if (isInProgressFriendActivity(type)) return 2;
	return 0;
}
