export const HELPDESK_POST = {
	MAX_OPEN_POSTS_PER_SCOPE: 3,
	MESSAGE_MAX_LENGTH: 2000,
	URL_MAX_LENGTH: 500,
	IMAGES_MAX_COUNT: 3,
	/** Longest side of an attached image; the client downscales bigger ones. */
	IMAGE_MAX_DIMENSION_PX: 1920,
	/** Decoded bytes of one attached image, well above what a downscaled one takes. */
	IMAGE_MAX_BYTES: 2 * 1024 * 1024,
	/** How long a resolved post's thread stays in its requester's chat sidebar. */
	SIDEBAR_HOURS_AFTER_RESOLVE: 48,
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
	"OTHER",
] as const;

export type HelpdeskCategory = (typeof SITE_HELPDESK_CATEGORIES)[number];

/** How a resolved post ended. */
const HELPDESK_OUTCOMES = ["RESOLVED", "CANCELED"] as const;

export type HelpdeskOutcome = (typeof HELPDESK_OUTCOMES)[number];

export type HelpdeskPostStatus = "OPEN" | "ASSIGNED" | "RESOLVED";

/** The lifecycle actions a handler takes on a post, see `HelpdeskPost.handlerActionsOf`. */
const HELPDESK_HANDLER_ACTIONS = [
	"ASSIGN_TO_ME",
	"UNASSIGN",
	"RESOLVE",
	"REOPEN",
	"ESCALATE",
	"DEESCALATE",
] as const;

export type HelpdeskHandlerAction = (typeof HELPDESK_HANDLER_ACTIONS)[number];

/** What a handler can do for the requester in one press, resolving the post with it, see `HelpdeskOneClick.server.ts`. */
export type HelpdeskOneClickAction =
	| "GRANT_ARTIST"
	| "GRANT_VIDEO_ADDER"
	| "UPDATE_FRIEND_CODE"
	| "LINK_PLAYER";

/** Channel of the site helpdesk's inbox: it refetches on new posts, messages and status changes. Site staff only. */
export const SITE_HELPDESK_INBOX_CHANNEL = "helpdesk-inbox";

/** Values of a post's category specific fields, keyed by field name. */
export type HelpdeskPostFields = Record<string, string | number | null>;

/** What a helpdesk asks its users to read before they open a request, `from` naming who wrote it. */
export interface ReadBeforeAskingNote {
	from: string;
	text: string;
}
