import { CHANNEL_PREFIX } from "~/features/events/events-types";

export const HELPDESK_POST = {
	MAX_OPEN_POSTS_PER_SCOPE: 3,
	/** Posts one user can file in 24 hours on every helpdesk together, so canceling and filing again can't flood the handlers. */
	MAX_POSTS_PER_DAY: 10,
	MESSAGE_MAX_LENGTH: 2000,
	/** A tournament's read-before-asking text. */
	READ_BEFORE_ASKING_MAX_LENGTH: 2000,
	URL_MAX_LENGTH: 500,
	IMAGES_MAX_COUNT: 3,
	/** Longest side of an attached image; the client downscales bigger ones. */
	IMAGE_MAX_DIMENSION_PX: 1920,
	/** Decoded bytes of one attached image, well above what a downscaled one takes. */
	IMAGE_MAX_BYTES: 2 * 1024 * 1024,
	/** How long a resolved post's thread stays in its requester's chat sidebar. */
	SIDEBAR_HOURS_AFTER_RESOLVE: 48,
	/** How long an unresolved post's thread stays there, so one nobody resolves doesn't stay forever. */
	SIDEBAR_DAYS_UNRESOLVED: 14,
};

/** A post's rooms are kept forever and never expire: whether they take messages follows the post's status instead. */
export const HELPDESK_CHAT_ROOM_EXPIRES_AT = new Date("9999-12-31T00:00:00Z");

/** Categories of the site helpdesk, in the order they are offered in the category picker. */
export const SITE_HELPDESK_CATEGORIES = [
	"REQUEST_ROLE",
	"CHANGE_FRIEND_CODE",
	"LINK_X_RANK",
	"MERGE_ACCOUNTS",
	"BUG_REPORT",
	"QUESTION",
	"BAN_APPEAL",
	"OTHER",
] as const;

/** Site categories only the admin answers, resolves and reopens while staff banned the requester (see `HelpdeskPost.answererIdsOf`); the other staff keep to internal notes. */
export const ADMIN_ANSWERED_CATEGORIES: HelpdeskCategory[] = ["BAN_APPEAL"];

/** Categories of a tournament's helpdesk, in the order they are offered in the category picker. */
export const TOURNAMENT_HELPDESK_CATEGORIES = [
	"ADD_PLAYER",
	"REMOVE_PLAYER",
	"CHANGE_CAPTAIN",
	"CHECK_IN_PROBLEM",
	"RULES_QUESTION",
	"OTHER",
] as const;

export type TournamentHelpdeskCategory =
	(typeof TOURNAMENT_HELPDESK_CATEGORIES)[number];

/** Tournament categories about the requester's team, only offered to a member of a team of the tournament. */
export const TOURNAMENT_TEAM_CATEGORIES: TournamentHelpdeskCategory[] = [
	"ADD_PLAYER",
	"REMOVE_PLAYER",
	"CHANGE_CAPTAIN",
	"CHECK_IN_PROBLEM",
];

/** Every category of every helpdesk. */
export const HELPDESK_CATEGORIES = [
	...SITE_HELPDESK_CATEGORIES,
	...TOURNAMENT_HELPDESK_CATEGORIES.filter((category) => category !== "OTHER"),
] as const;

export type HelpdeskCategory =
	| (typeof SITE_HELPDESK_CATEGORIES)[number]
	| TournamentHelpdeskCategory;

/** How a resolved post ended. */
const HELPDESK_OUTCOMES = ["RESOLVED", "CANCELED"] as const;

export type HelpdeskOutcome = (typeof HELPDESK_OUTCOMES)[number];

export type HelpdeskPostStatus = "OPEN" | "ASSIGNED" | "RESOLVED";

/** Whether a post's author is banned from the site and, if they are, whether staff revoked their helpdesk access for the ban. */
export type HelpdeskAuthorBanStatus =
	| "NOT_BANNED"
	| "BANNED"
	| "HELPDESK_REVOKED";

/** The lifecycle actions a handler takes on a post, see `HelpdeskPost.handlerActionsOf`. */
const HELPDESK_HANDLER_ACTIONS = [
	"ASSIGN_TO_ME",
	"UNASSIGN",
	"RESOLVE",
	"RESOLVE_AND_REVOKE_HELPDESK",
	"REVOKE_HELPDESK",
	"REOPEN",
	"ADD_PARTICIPANT",
	"ESCALATE",
	"DEESCALATE",
] as const;

export type HelpdeskHandlerAction = (typeof HELPDESK_HANDLER_ACTIONS)[number];

/** What a handler can do for the requester in one press, resolving the post with it, see `HelpdeskOneClick.server.ts`. */
export type HelpdeskOneClickAction =
	| "GRANT_ARTIST"
	| "GRANT_VIDEO_ADDER"
	| "UPDATE_FRIEND_CODE"
	| "LINK_PLAYER"
	| "ADD_PLAYER_TO_TEAM"
	| "REMOVE_PLAYER_FROM_TEAM"
	| "CHANGE_CAPTAIN"
	| "CHECK_IN_TEAM";

/** Channel of the site helpdesk's inbox: it refetches on new posts, messages and status changes. Site staff only. */
export const SITE_HELPDESK_INBOX_CHANNEL = "helpdesk-inbox";

/** Channel of a tournament helpdesk's inbox, like {@link SITE_HELPDESK_INBOX_CHANNEL}. A tournament topic, so anyone may subscribe: it only makes the page refetch through its loader. */
export const tournamentHelpdeskInboxChannel = (tournamentId: number) =>
	`${CHANNEL_PREFIX.tournament}${tournamentId}__helpdesk`;

/** Values of a post's category specific fields, keyed by field name. */
export type HelpdeskPostFields = Record<string, string | number | null>;

/** What a helpdesk asks its users to read (and tick that they did) before they open a request. */
export interface ReadBeforeAskingNote {
	text: string;
}
