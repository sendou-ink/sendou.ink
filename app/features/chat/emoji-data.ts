import * as Emojis from "./core/Emojis";
import * as Shortcodes from "./core/Shortcodes";

// skin tones and hair styles, only parts of other emojis; regional indicator letters (pieces of flags) have no group at all
const COMPONENT_GROUP = 2;

type EmojiEntry = Extract<Shortcodes.Entry, { kind: "emoji" }>;

interface DatasetEmoji {
	hexcode: string;
	label: string;
	unicode: string;
	group?: number;
	order?: number;
}

type DatasetShortcodes = Record<string, string | string[]>;

let loaded: EmojiEntry[] | null = null;
let loading: Promise<EmojiEntry[]> | null = null;

/** The emoji picker's entries if they have been loaded. */
export function loadedEmojiEntries() {
	return loaded;
}

/** Loads the emoji dataset (a chunk of its own, kept out of the main bundle) once, retrying on the next call if it failed. */
export function loadEmojiEntries() {
	loading ??= Promise.all([
		import("emojibase-data/en/compact.json"),
		import("emojibase-data/en/shortcodes/github.json"),
	])
		.then(([emojis, shortcodes]) => {
			loaded = emojiEntries(emojis.default, shortcodes.default);
			return loaded;
		})
		.catch((error) => {
			loading = null;
			throw error;
		});

	return loading;
}

function emojiEntries(
	emojis: DatasetEmoji[],
	shortcodesByHexcode: DatasetShortcodes,
): EmojiEntry[] {
	return emojis
		.filter(
			(emoji) =>
				emoji.group !== undefined &&
				emoji.group !== COMPONENT_GROUP &&
				Emojis.isEmoji(emoji.unicode),
		)
		.toSorted((a, b) => (a.order ?? 0) - (b.order ?? 0))
		.map((emoji) => ({
			kind: "emoji",
			emoji: emoji.unicode,
			shortcodes: [
				shortcodesByHexcode[emoji.hexcode] ?? Shortcodes.fromName(emoji.label),
			].flat(),
		}));
}
