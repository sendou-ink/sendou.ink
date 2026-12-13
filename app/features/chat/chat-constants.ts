export const MESSAGE_MAX_LENGTH = 200;
/** Encoded mentions take up a lot of characters so they're not counted towards the 200 max length,
 *  which means we need a separate max length for the entire message including characters not added by the user
 */
export const MESSAGE_MAX_RAW_LENGTH = 2_000;
export const CHAT_MENTION_SOUND = "chat_mention";

/** How many custom stickers and emotes a supporter can have (deleted ones not counted) and how big each file can be. */
export const CUSTOM_IMAGE_LIMITS = {
	STICKER: { maxCount: 10, maxBytes: 1024 * 1024 },
	EMOTE: { maxCount: 10, maxBytes: 256 * 1024 },
} as const;
export const CUSTOM_STICKER_NAME_MAX_LENGTH = 32;
export const CUSTOM_EMOTE_NAME_MIN_LENGTH = 2;
export const CUSTOM_EMOTE_NAME_MAX_LENGTH = 32;
