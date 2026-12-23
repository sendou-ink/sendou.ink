import * as Emojis from "./core/Emojis";
import type * as Shortcodes from "./core/Shortcodes";

type EmojiEntry = Extract<Shortcodes.Entry, { kind: "emoji" }>;

let loaded: EmojiEntry[] | null = null;
let loading: Promise<EmojiEntry[]> | null = null;

/** The emoji picker's entries if they have been loaded. */
export function loadedEmojiEntries() {
	return loaded;
}

/** Loads the emoji dataset (a chunk of its own, kept out of the main bundle) once, retrying on the next call if it failed. */
export function loadEmojiEntries() {
	loading ??= import("./data/emojis.json")
		.then((emojis) => {
			loaded = emojiEntries(emojis.default);
			return loaded;
		})
		.catch((error) => {
			loading = null;
			throw error;
		});

	return loading;
}

function emojiEntries(emojis: string[][]): EmojiEntry[] {
	return emojis
		.filter(([emoji]) => Emojis.isEmoji(emoji))
		.map(([emoji, ...shortcodes]) => ({ kind: "emoji", emoji, shortcodes }));
}
