export const MESSAGE_MAX_LENGTH = 200;
/** Encoded mentions take up a lot of characters so they're not counted towards the 200 max length,
 *  which means we need a separate max length for the entire message including characters not added by the user
 */
export const MESSAGE_MAX_RAW_LENGTH = 2_000;
export const CHAT_MENTION_SOUND = "chat_mention";

export const CUSTOM_STICKER_MAX_COUNT = 10;
export const CUSTOM_STICKER_MAX_BYTES = 512 * 1024;
export const CUSTOM_STICKER_NAME_MAX_LENGTH = 32;
