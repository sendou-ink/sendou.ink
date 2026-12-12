import type { PresenceStatus } from "~/features/presence/presence-types";

export const FRIEND = {
	MAX_PENDING_REQUESTS: 20,
	PENDING_REQUEST_EXPIRES_IN_MONTHS: 1,
	/** Friends looking for a tournament team only show when the tournament starts within this many days */
	LFG_SHOWN_DAYS_BEFORE_START: 7,
} as const;

export const SENDOUQ_ACTIVITY_LABEL = "SendouQ";

export type FriendActivityType =
	| "SENDOUQ_MATCH"
	| "TOURNAMENT_MATCH"
	| "TOURNAMENT_WAITING"
	/** In a SendouQ group with room for more members */
	| "SENDOUQ"
	/** In a full SendouQ group queueing for a match */
	| "SENDOUQ_LOOKING"
	| "TOURNAMENT_SUB"
	/** Present in a lobby, i.e. checked in or playing, with a spot free and the viewer not in it */
	| "LOBBY"
	/** Present in a lobby with no spot free and the viewer not in it */
	| "LOBBY_PLAYING"
	/** Signed up for a lobby starting soon that the viewer could join too */
	| "LOBBY_UPCOMING";

export type FriendActivityBadge = "MATCH" | "NEXT" | "LOOKING" | "IN_LOBBY";

const PRESENCE_SORT_VALUE: Record<PresenceStatus, number> = {
	STREAMING: 0,
	FREE_TO_PLAY: 1,
	ONLINE: 2,
	IDLE: 3,
	OFFLINE: 4,
};

const ACTIVITY_BADGE: Record<FriendActivityType, FriendActivityBadge | null> = {
	SENDOUQ_MATCH: "MATCH",
	TOURNAMENT_MATCH: "MATCH",
	TOURNAMENT_WAITING: "NEXT",
	SENDOUQ: null,
	SENDOUQ_LOOKING: "LOOKING",
	TOURNAMENT_SUB: null,
	LOBBY: null,
	LOBBY_PLAYING: "IN_LOBBY",
	LOBBY_UPCOMING: null,
};

export function friendActivityBadge(type: FriendActivityType | null) {
	if (!type) return null;

	return ACTIVITY_BADGE[type];
}

export function isInProgressFriendActivity(type: FriendActivityType | null) {
	return friendActivityBadge(type) !== null;
}

export function friendActivitySortValue(type: FriendActivityType | null) {
	if (type === "SENDOUQ" || type === "LOBBY") return 4;
	if (type === "TOURNAMENT_SUB" || type === "LOBBY_UPCOMING") return 3;
	if (isInProgressFriendActivity(type)) return 2;
	return 0;
}

/** Section of the friends list: pinned friends with activity at the top, then the rest with activity, then pinned ones and then the rest, each by their status (streaming, free to play, online, idle, offline). Lower sorts first. */
export function friendSectionSortValue({
	isPinned,
	activityType,
	presence,
}: {
	isPinned: boolean;
	activityType: FriendActivityType | null;
	presence: PresenceStatus;
}) {
	const hasActivity = activityType !== null;

	if (isPinned && hasActivity) return 0;
	if (hasActivity) return 1;

	const presenceTiers = Object.keys(PRESENCE_SORT_VALUE).length;
	if (isPinned) return 2 + PRESENCE_SORT_VALUE[presence];
	return 2 + presenceTiers + PRESENCE_SORT_VALUE[presence];
}
