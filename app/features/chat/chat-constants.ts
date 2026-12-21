import type { ChatRoomType } from "./chat-types";

export const MESSAGE_MAX_LENGTH = 200;
/** Helpdesk threads and notes, where a request or its answer often takes some explaining. The longest any room takes. */
export const HELPDESK_MESSAGE_MAX_LENGTH = 500;
/** Encoded mentions take up a lot of characters so they're not counted towards the max length,
 *  which means we need a separate max length for the entire message including characters not added by the user
 */
const RAW_LENGTH_PER_COUNTED_CHARACTER = 10;

/** Most characters a message may count in a room of the type. */
export function messageMaxLength(roomType: ChatRoomType) {
	return roomType === "HELPDESK_POST" || roomType === "HELPDESK_NOTES"
		? HELPDESK_MESSAGE_MAX_LENGTH
		: MESSAGE_MAX_LENGTH;
}

/** Most characters of the sent (encoded) message whose counted length may be `maxLength`. */
export function messageMaxRawLength(maxLength: number) {
	return maxLength * RAW_LENGTH_PER_COUNTED_CHARACTER;
}
export const CHAT_MENTION_SOUND = "chat_mention";

/** How many custom stickers and emotes a supporter can have (deleted ones not counted) and how big each file can be. */
export const CUSTOM_IMAGE_LIMITS = {
	STICKER: { maxCount: 10, maxBytes: 1024 * 1024 },
	EMOTE: { maxCount: 10, maxBytes: 256 * 1024 },
} as const;
export const CUSTOM_STICKER_NAME_MAX_LENGTH = 32;
export const CUSTOM_EMOTE_NAME_MIN_LENGTH = 2;
export const CUSTOM_EMOTE_NAME_MAX_LENGTH = 32;
