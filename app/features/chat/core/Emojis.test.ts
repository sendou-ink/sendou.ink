import { describe, expect, test } from "vitest";
import * as Emojis from "./Emojis";

describe("Emojis.token", () => {
	test.each([
		{ why: "a single code point", emoji: "👍", expected: "<emoji-1f44d>" },
		{
			why: "a variation selector",
			emoji: "❤️",
			expected: "<emoji-2764-fe0f>",
		},
		{
			why: "a skin tone",
			emoji: "👍🏽",
			expected: "<emoji-1f44d-1f3fd>",
		},
		{
			why: "a zero width joiner sequence",
			emoji: "👩‍💻",
			expected: "<emoji-1f469-200d-1f4bb>",
		},
		{ why: "a flag", emoji: "🇫🇮", expected: "<emoji-1f1eb-1f1ee>" },
	])("$why", ({ emoji, expected }) => {
		expect(Emojis.token(emoji)).toBe(expected);
	});
});

describe("Emojis.split", () => {
	test.each([
		{
			why: "text around an emoji",
			contents: "gg <emoji-1f44d> all",
			expected: [
				{ type: "text", text: "gg " },
				{ type: "emoji", emoji: "👍" },
				{ type: "text", text: " all" },
			],
		},
		{
			why: "emojis next to each other",
			contents: "<emoji-1f469-200d-1f4bb><emoji-2764-fe0f>",
			expected: [
				{ type: "emoji", emoji: "👩‍💻" },
				{ type: "emoji", emoji: "❤️" },
			],
		},
		{
			why: "text alone",
			contents: "hello",
			expected: [{ type: "text", text: "hello" }],
		},
		{
			why: "a token beyond the last code point stays text",
			contents: "<emoji-ffffff>",
			expected: [{ type: "text", text: "<emoji-ffffff>" }],
		},
	])("$why", ({ contents, expected }) => {
		expect(Emojis.split(contents)).toEqual(expected);
	});
});

describe("Emojis.collapseTokens", () => {
	test("counts each emoji as one character", () => {
		expect(
			Emojis.collapseTokens("gg <emoji-1f469-200d-1f4bb><emoji-1f44d>"),
		).toHaveLength(5);
	});
});

describe("Emojis.hasValid", () => {
	test.each([
		{ why: "no emojis", contents: "hi", expected: true },
		{ why: "an emoji", contents: "hi <emoji-1f44d>", expected: true },
		{
			why: "an emoji sequence",
			contents: "<emoji-1f469-200d-1f4bb> <emoji-1f1eb-1f1ee>",
			expected: true,
		},
		{ why: "a letter", contents: "<emoji-41>", expected: false },
		{
			why: "two emojis in one token",
			contents: "<emoji-1f44d-1f44d>",
			expected: false,
		},
		{
			why: "a direction override",
			contents: "<emoji-202e>",
			expected: false,
		},
		{
			why: "beyond the last code point",
			contents: "<emoji-ffffff>",
			expected: false,
		},
	])("$why", ({ contents, expected }) => {
		expect(Emojis.hasValid(contents)).toBe(expected);
	});
});

describe("Emojis.encode", () => {
	test.each([
		{
			why: "an emoji glyph",
			text: "gg 👍🏽!",
			expected: "gg <emoji-1f44d-1f3fd>!",
		},
		{
			why: "a text style symbol stays text",
			text: "© 2026 ❤",
			expected: "© 2026 ❤",
		},
		{
			why: "digits stay text",
			text: "1 # *",
			expected: "1 # *",
		},
		{
			why: "tokens stay as they are",
			text: "<mention-1> <emote-weapon-40> 😂",
			expected: "<mention-1> <emote-weapon-40> <emoji-1f602>",
		},
	])("$why", ({ text, expected }) => {
		expect(Emojis.encode(text)).toBe(expected);
	});
});
