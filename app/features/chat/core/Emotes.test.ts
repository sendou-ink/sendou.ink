import { describe, expect, test } from "vitest";
import * as Emotes from "./Emotes";

describe("Emotes.token", () => {
	test.each([
		{
			why: "a main weapon",
			emote: { type: "weapon", id: 40 } as const,
			expected: "<emote-weapon-40>",
		},
		{
			why: "an ability",
			emote: { type: "ability", id: "ISM" } as const,
			expected: "<emote-ability-ISM>",
		},
		{
			why: "a page icon with a dash in its name",
			emote: { type: "nav", id: "comp-analyzer" } as const,
			expected: "<emote-nav-comp-analyzer>",
		},
	])("$why", ({ emote, expected }) => {
		expect(Emotes.token(emote)).toBe(expected);
	});
});

describe("Emotes.split", () => {
	test.each([
		{
			why: "text around emotes",
			contents: "gg <emote-weapon-40><emote-nav-comp-analyzer> all",
			expected: [
				{ type: "text", text: "gg " },
				{ type: "emote", emote: { type: "weapon", id: 40 } },
				{ type: "emote", emote: { type: "nav", id: "comp-analyzer" } },
				{ type: "text", text: " all" },
			],
		},
		{
			why: "an unknown emote stays text",
			contents: "<emote-weapon-99999>",
			expected: [{ type: "text", text: "<emote-weapon-99999>" }],
		},
		{
			why: "a custom emote by its id",
			contents: "hi <emote-12>",
			expected: [
				{ type: "text", text: "hi " },
				{ type: "customEmote", id: 12 },
			],
		},
		{
			why: "a malformed custom emote id stays text",
			contents: "<emote-012>",
			expected: [{ type: "text", text: "<emote-012>" }],
		},
	])("$why", ({ contents, expected }) => {
		expect(Emotes.split(contents)).toEqual(expected);
	});
});

describe("Emotes.collapseTokens", () => {
	test("counts each emote as one character", () => {
		expect(
			Emotes.collapseTokens("gg <emote-weapon-40><emote-ability-ISM>"),
		).toHaveLength(5);
	});
});

describe("Emotes.hasValid", () => {
	test.each([
		{ why: "no emotes", contents: "hi", expected: true },
		{
			why: "known emotes of every kind",
			contents:
				"<emote-weapon-40><emote-sub-0><emote-special-1><emote-ability-ISM><emote-nav-builds>",
			expected: true,
		},
		{
			why: "an unknown weapon",
			contents: "<emote-weapon-99999>",
			expected: false,
		},
		{ why: "an unknown kind", contents: "<emote-gear-1>", expected: false },
		{
			why: "site and custom emotes",
			contents: "<emote-weapon-40><emote-12>",
			expected: true,
		},
		{
			why: "a custom id with a leading zero",
			contents: "<emote-012>",
			expected: false,
		},
		{ why: "a custom id of zero", contents: "<emote-0>", expected: false },
		{
			why: "a custom id past the safe integers",
			contents: "<emote-99999999999999999999>",
			expected: false,
		},
	])("$why", ({ contents, expected }) => {
		expect(Emotes.hasValid(contents)).toBe(expected);
	});
});

describe("Emotes.customToken", () => {
	test("is the id in an emote token", () => {
		expect(Emotes.customToken(12)).toBe("<emote-12>");
	});
});

describe("Emotes.customEmoteIds", () => {
	test.each([
		{ why: "no emotes", contents: "hi", expected: [] },
		{
			why: "custom ones among site emotes, each once",
			contents: "<emote-12> <emote-weapon-40> <emote-3><emote-12>",
			expected: [12, 3],
		},
		{ why: "a malformed id", contents: "<emote-012>", expected: [] },
	])("$why", ({ contents, expected }) => {
		expect(Emotes.customEmoteIds(contents)).toEqual(expected);
	});
});

describe("Emotes.SITE_EMOTES", () => {
	test("every emote's token is unique and splits back to it", () => {
		const tokens = Emotes.SITE_EMOTES.map(Emotes.token);

		expect(new Set(tokens).size).toBe(tokens.length);
		for (const [i, token] of tokens.entries()) {
			expect(Emotes.split(token)).toEqual([
				{ type: "emote", emote: Emotes.SITE_EMOTES[i] },
			]);
		}
	});
});
