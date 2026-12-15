export const BAN_REASON_MAX_LENGTH = 200;

/** @internal */
export const ADMIN_DISCORD_ID = "79237403620945920";
export const ADMIN_ID = process.env.NODE_ENV === "test" ? 1 : 274;

//                        Panda  Scep  Acing Baja   Michi  hfcRed
export const STAFF_IDS = [11329, 9719, 9342, 20774, 23094, 27883];
/** The site staff, the admin included. */
export const SITE_STAFF_IDS = [ADMIN_ID, ...STAFF_IDS];
//                      hfcRed
export const DEV_IDS = [27883];
//                               hfcRed Dreamy Cafy   Acing
export const QA_IDS: number[] = [27883, 38176, 10654, 9342];

export const STAFF_DISCORD_IDS = [
	"138757634500067328",
	"184478601171828737",
	"342369454719631361",
	"785678909555474462",
	"725416982681223259",
];

/** How many users the season's most canceled and most reported lists on `/admin` show. */
export const ADMIN_MODERATION_TOP_USERS_LIMIT = 10;
/** How many of the latest cancels and reports `/admin` lists. */
export const ADMIN_MODERATION_RECENT_LIMIT = 25;

export const ADMIN_TABS = [
	"HELPDESK",
	"IMAGES",
	"CANCELS",
	"REPORTS",
	"MOD_LOG",
	"ACTIONS",
	"FRIEND_CODE",
	"CHAT_CUSTOM_IMAGES",
] as const;

/** How many entries one page of the mod log on `/admin` shows. */
export const MOD_ACTION_LOG_PAGE_SIZE = 50;

/** The roles staff can give a user from `/admin` (or a helpdesk one-click action). */
export type ModActionRole =
	| "ARTIST"
	| "VIDEO_ADDER"
	| "PUBLIC_MAP_NOTE_ADDER"
	| "TOURNAMENT_ORGANIZER"
	| "API_ACCESS";

/** What each kind of mod log entry stores besides who did it to whom. */
interface ModActionLogMetadataByType {
	BAN_USER: {
		reason: string | null;
		/** Timestamp, `null` = permanent. */
		expiresAt: number | null;
	};
	UNBAN_USER: null;
	ADD_MOD_NOTE: { text: string };
	DELETE_MOD_NOTE: { text: string };
	UPDATE_FRIEND_CODE: { friendCode: string };
	GIVE_ROLE: { role: ModActionRole };
	FORCE_PATRON: { patronTier: number; expiresAt: number };
	/** Target is the account kept, `mergedUsername` the one merged into it and deleted. */
	MIGRATE_ACCOUNT: { mergedUsername: string };
	/** Target is the user who claimed, `mergedUsername` the placeholder. */
	CLAIM_PLACEHOLDER: { mergedUsername: string };
	LINK_PLAYER: { playerId: number };
	TURN_OFF_NO_SCREEN: null;
	REJECT_IMAGE: null;
	REMOVE_CHAT_CUSTOM_IMAGE: {
		customImage: { id: number; kind: "EMOTE" | "STICKER"; name: string };
	};
	REFRESH_PLUS_TIERS: null;
	/** Taking away a banned user's access to the site helpdesk, from one of their helpdesk posts. */
	REVOKE_HELPDESK_ACCESS: null;
}

export type ModActionLogType = keyof ModActionLogMetadataByType;

/** One mod log entry as logged, its metadata matching its type. */
export type ModActionLogEntry = {
	[Type in ModActionLogType]: {
		type: Type;
		targetUserId: number | null;
		metadata: ModActionLogMetadataByType[Type];
	};
}[ModActionLogType];

/** The `ModActionLog.metadata` column: every field any entry type stores. `text` alone on entries backfilled from older logs. */
export type ModActionLogMetadata = {
	reason?: string | null;
	expiresAt?: number | null;
	text?: string;
	friendCode?: string;
	role?: ModActionRole;
	patronTier?: number;
	mergedUsername?: string;
	playerId?: number;
	customImage?: { id: number; kind: "EMOTE" | "STICKER"; name: string };
};
