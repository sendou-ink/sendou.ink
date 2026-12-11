import { describe, expect, test } from "vitest";
import * as Shortcodes from "./Shortcodes";

const emojiEntry = (
	emoji: string,
	...shortcodes: string[]
): Shortcodes.Entry => ({
	kind: "emoji",
	emoji,
	shortcodes,
});

const SPLATTERSHOT: Shortcodes.Entry = {
	kind: "emote",
	emote: { type: "weapon", id: 40 },
	shortcodes: ["splattershot"],
};

const CALENDAR_PAGE: Shortcodes.Entry = {
	kind: "emote",
	emote: { type: "nav", id: "calendar" },
	shortcodes: ["calendar"],
};

const CUSTOM_JOY = Shortcodes.customEmoteEntry({
	id: 12,
	name: "joy",
	fileName: "chat-emote-1-joy.png",
});

const ENTRY_BY_SHORTCODE = Shortcodes.index([
	SPLATTERSHOT,
	CALENDAR_PAGE,
	emojiEntry("👍", "+1", "thumbsup"),
	emojiEntry("😂", "joy"),
	emojiEntry("❤️", "heart"),
	emojiEntry("📅", "calendar", "date"),
]);

describe("Shortcodes.fromName", () => {
	test.each([
		{ name: "Splattershot", expected: "splattershot" },
		{ name: "Ink Saver (Main)", expected: "ink_saver_main" },
		{ name: ".52 Gal", expected: "52_gal" },
		{ name: "N-ZAP '85", expected: "n_zap_85" },
		{ name: "スプラシューター", expected: "スプラシューター" },
	])("$name", ({ name, expected }) => {
		expect(Shortcodes.fromName(name)).toBe(expected);
	});
});

describe("Shortcodes.isValidCustomName", () => {
	test.each([
		{ name: "booyah", expected: true },
		{ name: "big_smile_2", expected: true },
		{ name: "Booyah", expected: true },
		{ name: "イカ", expected: true },
		{ name: "big smile", expected: false },
		{ name: "booyah:", expected: false },
		{ name: "+1", expected: false },
		{ name: "", expected: false },
	])("$name", ({ name, expected }) => {
		expect(Shortcodes.isValidCustomName(name)).toBe(expected);
	});
});

describe("Shortcodes.index", () => {
	test("an earlier entry keeps a shortcode a later one shares", () => {
		expect(ENTRY_BY_SHORTCODE.get("calendar")).toBe(CALENDAR_PAGE);
		expect(ENTRY_BY_SHORTCODE.get("date")).toMatchObject({ emoji: "📅" });
	});
});

describe("Shortcodes.customEmoteEntry", () => {
	test("is found by the emote's name", () => {
		expect(CUSTOM_JOY.shortcodes).toEqual(["joy"]);
	});
});

describe("Shortcodes.draftText", () => {
	test.each([
		{ why: "an emoji's glyph", entry: emojiEntry("😂", "joy"), expected: "😂" },
		{
			why: "a site emote's token",
			entry: SPLATTERSHOT,
			expected: "<emote-weapon-40>",
		},
		{
			why: "a custom emote's token",
			entry: CUSTOM_JOY,
			expected: "<emote-12>",
		},
	])("$why", ({ entry, expected }) => {
		expect(Shortcodes.draftText(entry)).toBe(expected);
	});
});

describe("Shortcodes.encode", () => {
	test("a custom emote listed first takes the name of an emoji", () => {
		expect(
			Shortcodes.encode(
				"lol :joy: :thumbsup:",
				Shortcodes.index([CUSTOM_JOY, ...ENTRY_BY_SHORTCODE.values()]),
			),
		).toBe("lol <emote-12> 👍");
	});

	test.each([
		{
			why: "an emoji's shortcode",
			text: "gg :thumbsup:",
			expected: "gg 👍",
		},
		{
			why: "an emote's shortcode",
			text: "main :splattershot:",
			expected: "main <emote-weapon-40>",
		},
		{
			why: "a shortcode in other case",
			text: ":JOY:",
			expected: "😂",
		},
		{
			why: "shortcodes next to each other",
			text: ":joy::splattershot:",
			expected: "😂<emote-weapon-40>",
		},
		{
			why: "an unknown shortcode stays text",
			text: "a :nope: b",
			expected: "a :nope: b",
		},
		{
			why: "a shortcode inside a word stays text",
			text: "time 12:joy:",
			expected: "time 12:joy:",
		},
		{
			why: "other tokens stay as they are",
			text: "<mention-1> :+1:",
			expected: "<mention-1> 👍",
		},
	])("$why", ({ text, expected }) => {
		expect(Shortcodes.encode(text, ENTRY_BY_SHORTCODE)).toBe(expected);
	});
});

describe("Shortcodes.activeQuery", () => {
	test.each([
		{ why: "a query", text: "hi :smi", expected: { query: "smi", start: 3 } },
		{ why: "at the start", text: ":+1", expected: { query: "+1", start: 0 } },
		{ why: "a bare colon", text: "hi :", expected: null },
		{ why: "inside a word", text: "12:30", expected: null },
		{ why: "after a space", text: ":smile done", expected: null },
		{ why: "a closed shortcode", text: ":smile:", expected: null },
	])("$why", ({ text, expected }) => {
		expect(Shortcodes.activeQuery(text, text.length)).toEqual(expected);
	});

	test("only looks before the caret", () => {
		expect(Shortcodes.activeQuery(":smile and more", 4)).toEqual({
			query: "smi",
			start: 0,
		});
	});
});

describe("Shortcodes.completed", () => {
	test.each([
		{
			why: "an emoji's shortcode",
			text: "gg :joy:",
			expected: { start: 3, entry: emojiEntry("😂", "joy") },
		},
		{
			why: "an emote's shortcode",
			text: ":splattershot:",
			expected: { start: 0, entry: SPLATTERSHOT },
		},
		{ why: "an unknown shortcode", text: "gg :nope:", expected: null },
		{ why: "inside a word", text: "12:joy:", expected: null },
		{ why: "not closed", text: ":joy", expected: null },
	])("$why", ({ text, expected }) => {
		expect(Shortcodes.completed(text, text.length, ENTRY_BY_SHORTCODE)).toEqual(
			expected,
		);
	});
});

describe("Shortcodes.suggestions", () => {
	const ENTRIES = [
		emojiEntry("😄", "smile"),
		emojiEntry("😏", "smirk"),
		emojiEntry("😺", "smiley_cat"),
		emojiEntry("🙂", "slightly_smiling_face"),
	];

	test("lists entries starting with the query before those containing it", () => {
		expect(
			Shortcodes.suggestions(ENTRIES, "smi").map(
				(entry) => entry.kind === "emoji" && entry.emoji,
			),
		).toEqual(["😄", "😏", "😺", "🙂"]);
	});

	test("puts custom emotes first among those starting with the query", () => {
		const customSmirk = Shortcodes.customEmoteEntry({
			id: 3,
			name: "smirking_squid",
			fileName: "chat-emote-1-squid.png",
		});
		const customWithin = Shortcodes.customEmoteEntry({
			id: 4,
			name: "big_smile",
			fileName: "chat-emote-1-big.png",
		});

		expect(
			Shortcodes.suggestions(
				[...ENTRIES, customWithin, customSmirk],
				"smi",
			).map((entry) => entry.shortcodes[0]),
		).toEqual([
			"smirking_squid",
			"smile",
			"smirk",
			"smiley_cat",
			"big_smile",
			"slightly_smiling_face",
		]);
	});

	test("puts the shortest matching shortcode first", () => {
		const entries = [emojiEntry("🫯", "fight_cloud"), emojiEntry("🔥", "fire")];

		expect(
			Shortcodes.suggestions(entries, "fi").map(
				(entry) => entry.kind === "emoji" && entry.emoji,
			),
		).toEqual(["🔥", "🫯"]);
	});

	test.each([
		{ why: "one character", query: "s" },
		{ why: "nothing", query: "" },
	])("suggests nothing for a query of $why", ({ query }) => {
		expect(Shortcodes.suggestions(ENTRIES, query)).toEqual([]);
	});
});

describe("Shortcodes.shortcodeFor", () => {
	const THUMBS_UP = emojiEntry("👍", "+1", "thumbsup");

	test.each([
		{
			why: "the one starting with the query",
			query: "th",
			expected: "thumbsup",
		},
		{ why: "the first when none match", query: "zz", expected: "+1" },
	])("$why", ({ query, expected }) => {
		expect(Shortcodes.shortcodeFor(THUMBS_UP, query)).toBe(expected);
	});
});
