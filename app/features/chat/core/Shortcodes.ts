/**
 * The `:shortcode:` picker of the chat box: emojis, site emotes and the sender's own custom emotes found by
 * name. Typing `:` and a name suggests the matches; a typed `:name:` becomes the emoji or emote once closed or
 * on send. Where entries share a name, the earlier one takes it: the sender's custom emotes come first, then
 * site emotes, then emojis (an emoji is still picked from the list as its glyph), so a site emote's name
 * means the same with or without the lazily loaded emoji data.
 */
import * as R from "remeda";
import type { CustomChatImage } from "../chat-types";
import * as Emotes from "./Emotes";

const SHORTCODE_REGEX = /(?<![\p{L}\p{N}_]):([\p{L}\p{N}_+-]+):/gu;
const QUERY_REGEX = /(?:^|[^\p{L}\p{N}_]):([\p{L}\p{N}_+-]+)$/u;
const COMPLETED_SHORTCODE_REGEX = /(?:^|[^\p{L}\p{N}_]):([\p{L}\p{N}_+-]+):$/u;
const CUSTOM_NAME_REGEX = /^[\p{L}\p{N}_]+$/u;
const MIN_QUERY_LENGTH = 2;
const MAX_SUGGESTIONS = 8;

export type Entry =
	| { kind: "emoji"; emoji: string; shortcodes: string[] }
	| { kind: "emote"; emote: Emotes.SiteEmote; shortcodes: string[] }
	| { kind: "customEmote"; emote: CustomChatImage; shortcodes: string[] };

/** The shortcode for a name: lowercased, with `_` between its words (`Ink Saver (Main)` is `ink_saver_main`). */
export function fromName(name: string) {
	return name
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "_")
		.replace(/^_|_$/g, "");
}

/** Whether a name works as a custom emote's shortcode as is: letters, numbers and `_` only, as a typed `:shortcode:` is matched. */
export function isValidCustomName(name: string) {
	return CUSTOM_NAME_REGEX.test(name);
}

/** Entries by each of their shortcodes, an earlier entry keeping a shortcode a later one shares. */
export function index(entries: Entry[]) {
	const entryByShortcode = new Map<string, Entry>();
	for (const entry of entries) {
		for (const shortcode of entry.shortcodes) {
			if (!entryByShortcode.has(shortcode)) {
				entryByShortcode.set(shortcode, entry);
			}
		}
	}

	return entryByShortcode;
}

/**
 * Turns the `:shortcode:` text matching a known entry into the emoji's glyph or the emote's token,
 * leaving unknown shortcodes as they were typed. A shortcode only counts at the start of a word, as with
 * mentions.
 */
export function encode(
	text: string,
	entryByShortcode: ReadonlyMap<string, Entry>,
) {
	return text.replace(SHORTCODE_REGEX, (shortcodeText, shortcode: string) => {
		const entry = entryByShortcode.get(shortcode.toLowerCase());
		if (!entry) return shortcodeText;

		return draftText(entry);
	});
}

/** What an entry is written as in a message: an emoji's glyph, an emote's token. */
export function draftText(entry: Entry) {
	switch (entry.kind) {
		case "emoji":
			return entry.emoji;
		case "emote":
			return Emotes.token(entry.emote);
		case "customEmote":
			return Emotes.customToken(entry.emote.id);
	}
}

/** A supporter's custom emote as an entry, its name being its shortcode. */
export function customEmoteEntry(emote: CustomChatImage): Entry {
	return { kind: "customEmote", emote, shortcodes: [emote.name] };
}

/** The `:query` being typed right before the caret, if any. */
export function activeQuery(text: string, caret: number) {
	const match = QUERY_REGEX.exec(text.slice(0, caret));
	if (!match) return null;

	return { query: match[1], start: caret - match[1].length - 1 };
}

/**
 * The entry whose `:shortcode:` the caret has just closed, with where the shortcode starts, so the closing
 * `:` can turn it into the emoji or emote.
 */
export function completed(
	text: string,
	caret: number,
	entryByShortcode: ReadonlyMap<string, Entry>,
) {
	const match = COMPLETED_SHORTCODE_REGEX.exec(text.slice(0, caret));
	if (!match) return null;

	const entry = entryByShortcode.get(match[1].toLowerCase());
	if (!entry) return null;

	return { start: caret - match[1].length - 2, entry };
}

/**
 * Entries with a shortcode matching the query: those with a shortcode starting with it first, among them the
 * sender's custom emotes first, then the shorter the shortcode the earlier, ties in the order of `entries`.
 * Queries shorter than two characters match nothing, so `:D` and `:P` stay text.
 */
export function suggestions(entries: Entry[], query: string) {
	if (query.length < MIN_QUERY_LENGTH) return [];

	const normalizedQuery = query.toLowerCase();
	const matches = entries.flatMap((entry, position) => {
		const matching = entry.shortcodes.filter((shortcode) =>
			shortcode.includes(normalizedQuery),
		);
		if (matching.length === 0) return [];

		const startingWith = matching.filter((shortcode) =>
			shortcode.startsWith(normalizedQuery),
		);
		const best = startingWith.length > 0 ? startingWith : matching;

		return [
			{
				entry,
				position,
				startsWith: startingWith.length > 0,
				length: Math.min(...best.map((shortcode) => shortcode.length)),
			},
		];
	});

	return R.sortBy(
		matches,
		[(match) => match.startsWith, "desc"],
		[(match) => match.entry.kind === "customEmote", "desc"],
		(match) => match.length,
		(match) => match.position,
	)
		.slice(0, MAX_SUGGESTIONS)
		.map((match) => match.entry);
}

/** The shortcode an entry is shown with for a query: the first one starting with it, else containing it, else its first. */
export function shortcodeFor(entry: Entry, query: string) {
	const normalizedQuery = query.toLowerCase();

	return (
		entry.shortcodes.find((shortcode) =>
			shortcode.startsWith(normalizedQuery),
		) ??
		entry.shortcodes.find((shortcode) => shortcode.includes(normalizedQuery)) ??
		entry.shortcodes[0]
	);
}
