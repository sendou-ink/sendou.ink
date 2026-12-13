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
