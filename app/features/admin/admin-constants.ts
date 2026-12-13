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
	"ACTIONS",
	"FRIEND_CODE",
	"CHAT_CUSTOM_IMAGES",
] as const;
