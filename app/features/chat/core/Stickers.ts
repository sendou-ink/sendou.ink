/**
 * Stickers in chat messages: one big image after the text, sent as a `<sticker-…>` token. A built-in
 * sticker's id is its slug (`<sticker-booyah>`), a supporter's custom sticker's id its number
 * (`<sticker-12>`); built-in slugs all have letters, so the two never clash.
 */
const MAX_SUGGESTIONS = 8;

/** @internal */
export const CHAT_STICKERS = [
	{ id: "booyah", name: "Booyah" },
	{ id: "despair", name: "Despair" },
	{ id: "flare", name: "Flare" },
	{ id: "i-got-this", name: "I got this" },
	{ id: "like", name: "Like" },
	{ id: "nighty-night", name: "Nighty night" },
	{ id: "no", name: "No" },
	{ id: "ok-1", name: "OK" },
	{ id: "ok-2", name: "OK" },
	{ id: "omw", name: "OMW" },
	{ id: "on-my-way", name: "On my way" },
	{ id: "snipe", name: "Snipe" },
	{ id: "sorry", name: "Sorry" },
	{ id: "stare", name: "Stare" },
	{ id: "stay-fresh", name: "Stay fresh" },
	{ id: "surprise", name: "Surprise" },
	{ id: "thank-you-1", name: "Thank you" },
	{ id: "thank-you-2", name: "Thank you" },
	{ id: "vibe", name: "Vibe" },
	{ id: "what", name: "What" },
	{ id: "where-u-at", name: "Where you at" },
] as const;

export type ChatSticker = (typeof CHAT_STICKERS)[number];

const STICKER_TOKEN_REGEX = /<sticker-([a-z0-9-]+)>/g;
const STICKER_QUERY_REGEX = /(?:^|[^\p{L}\p{N}_])\+([^\s+]*)$/u;

const CUSTOM_STICKER_ID_REGEX = /^[1-9]\d*$/;

/** The token of a built-in sticker (by slug) or a custom sticker (by id). */
export function token(stickerId: string | number) {
	return `<sticker-${stickerId}>`;
}

/** The message text without its sticker token, and the sticker: a built-in one, or a custom one's id. */
export function split(contents: string) {
	const stickerId = stickerIds(contents)[0];

	return {
		text: contents.replace(STICKER_TOKEN_REGEX, "").trim(),
		sticker: findSticker(stickerId),
		customStickerId: customId(stickerId),
	};
}

/** The id of the message's custom sticker, `null` when it has none. */
export function customStickerId(contents: string) {
	return customId(stickerIds(contents)[0]);
}

/** Whether the message has at most one sticker, a known built-in one or a well-formed custom sticker id. Whether the custom sticker exists and may be sent is up to the server. */
export function hasValid(contents: string) {
	const ids = stickerIds(contents);
	return (
		ids.length <= 1 &&
		ids.every((id) => findSticker(id) !== null || customId(id) !== null)
	);
}

export function activeQuery(text: string, caret: number) {
	const match = STICKER_QUERY_REGEX.exec(text.slice(0, caret));
	if (!match) return null;

	return { query: match[1], start: caret - match[1].length - 1 };
}

/** The stickers whose name contains the query, at most eight: the sender's own custom stickers first, then the built-in ones. */
export function suggestions<T extends { name: string }>(
	query: string,
	customStickers: readonly T[],
): Array<
	{ type: "custom"; sticker: T } | { type: "builtIn"; sticker: ChatSticker }
> {
	const normalizedQuery = query.toLowerCase();
	const matches = (sticker: { name: string }) =>
		sticker.name.toLowerCase().includes(normalizedQuery);

	return [
		...customStickers
			.filter(matches)
			.map((sticker) => ({ type: "custom" as const, sticker })),
		...CHAT_STICKERS.filter(matches).map((sticker) => ({
			type: "builtIn" as const,
			sticker,
		})),
	].slice(0, MAX_SUGGESTIONS);
}

function findSticker(stickerId: string | undefined): ChatSticker | null {
	return CHAT_STICKERS.find((sticker) => sticker.id === stickerId) ?? null;
}

function customId(stickerId: string | undefined) {
	if (!stickerId || !CUSTOM_STICKER_ID_REGEX.test(stickerId)) return null;

	const id = Number(stickerId);
	return Number.isSafeInteger(id) ? id : null;
}

function stickerIds(contents: string) {
	return Array.from(
		contents.matchAll(STICKER_TOKEN_REGEX),
		(match) => match[1],
	);
}
