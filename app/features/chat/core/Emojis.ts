/**
 * Emojis in chat messages, sent as `<emoji-…>` tokens holding the emoji's code points in hex
 * (`<emoji-1f44d>` is 👍), so a token decodes to its glyph without any emoji data and stays valid whatever
 * shortcode dataset the picker uses. Every emoji glyph of a message becomes a token on send.
 */

import * as R from "remeda";

const EMOJI_TOKEN_REGEX = /<emoji-([0-9a-f]{1,6}(?:-[0-9a-f]{1,6})*)>/g;
// built on first use: constructing one takes milliseconds, which every page load paid on import
const emojiRegex = R.once(() => regexOrNull("\\p{RGI_Emoji}", "gv"));
const singleEmojiRegex = R.once(() => regexOrNull("^\\p{RGI_Emoji}$", "v"));
const MAX_CODE_POINT = 0x10ffff;

type MessagePart =
	| { type: "text"; text: string }
	| { type: "emoji"; emoji: string };

/**
 * The token an emoji is sent as.
 * @internal
 */
export function token(emoji: string) {
	const codePoints = Array.from(emoji, (character) =>
		character.codePointAt(0)!.toString(16),
	);

	return `<emoji-${codePoints.join("-")}>`;
}

/** Splits message text into plain text and emojis, decoding each emoji token to its glyph. */
export function split(contents: string): MessagePart[] {
	const parts: MessagePart[] = [];
	let lastIndex = 0;

	for (const match of contents.matchAll(EMOJI_TOKEN_REGEX)) {
		if (match.index > lastIndex) {
			parts.push({
				type: "text",
				text: contents.slice(lastIndex, match.index),
			});
		}
		const emoji = decode(match[1]);
		parts.push(
			emoji === null
				? { type: "text", text: match[0] }
				: { type: "emoji", emoji },
		);
		lastIndex = match.index + match[0].length;
	}

	if (lastIndex < contents.length) {
		parts.push({ type: "text", text: contents.slice(lastIndex) });
	}

	return parts;
}

/** Replaces each emoji token with a single character, so a message's length counts an emoji as one character. */
export function collapseTokens(contents: string) {
	return contents.replace(EMOJI_TOKEN_REGEX, "e");
}

/** Whether every emoji token of a message decodes to a single emoji. */
export function hasValid(contents: string) {
	return Array.from(contents.matchAll(EMOJI_TOKEN_REGEX)).every((match) =>
		isEmoji(decode(match[1]) ?? ""),
	);
}

/** Turns every emoji glyph of the text into an emoji token. */
export function encode(text: string) {
	const regex = emojiRegex();

	return regex ? text.replace(regex, token) : text;
}

/** Whether the text is a single emoji known to the running platform's Unicode data. */
export function isEmoji(text: string) {
	return singleEmojiRegex()?.test(text) ?? false;
}

function decode(payload: string) {
	const codePoints = payload
		.split("-")
		.map((codePoint) => Number.parseInt(codePoint, 16));
	if (codePoints.some((codePoint) => codePoint > MAX_CODE_POINT)) return null;

	return String.fromCodePoint(...codePoints);
}

// the `v` flag throws on browsers older than Safari 17, which then go without emojis
function regexOrNull(pattern: string, flags: string) {
	try {
		return new RegExp(pattern, flags);
	} catch {
		return null;
	}
}
