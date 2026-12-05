import { describe, expect, test } from "vitest";
import * as Stickers from "./Stickers";

describe("Stickers.split", () => {
	test.each([
		{
			why: "text with a sticker",
			contents: "good game <sticker-booyah>",
			expected: { text: "good game", stickerId: "booyah", customId: null },
		},
		{
			why: "a sticker alone",
			contents: "<sticker-booyah>",
			expected: { text: "", stickerId: "booyah", customId: null },
		},
		{
			why: "text alone",
			contents: "hello",
			expected: { text: "hello", stickerId: undefined, customId: null },
		},
		{
			why: "an unknown sticker shows nothing",
			contents: "hi <sticker-gone>",
			expected: { text: "hi", stickerId: undefined, customId: null },
		},
		{
			why: "a custom sticker",
			contents: "gg <sticker-12>",
			expected: { text: "gg", stickerId: undefined, customId: 12 },
		},
	])("$why", ({ contents, expected }) => {
		const { text, sticker, customStickerId } = Stickers.split(contents);

		expect({ text, stickerId: sticker?.id, customId: customStickerId }).toEqual(
			expected,
		);
	});
});

describe("Stickers.customStickerId", () => {
	test.each([
		{ why: "a custom sticker", contents: "hi <sticker-7>", expected: 7 },
		{ why: "a built-in sticker", contents: "<sticker-ok-1>", expected: null },
		{ why: "no sticker", contents: "hi", expected: null },
		{ why: "a leading zero", contents: "<sticker-07>", expected: null },
		{ why: "zero", contents: "<sticker-0>", expected: null },
		{
			why: "past the safe integers",
			contents: "<sticker-99999999999999999999>",
			expected: null,
		},
	])("$why", ({ contents, expected }) => {
		expect(Stickers.customStickerId(contents)).toBe(expected);
	});
});

describe("Stickers.hasValid", () => {
	test.each([
		{ why: "no sticker", contents: "hi", expected: true },
		{
			why: "one known sticker",
			contents: "hi <sticker-booyah>",
			expected: true,
		},
		{
			why: "two stickers",
			contents: "<sticker-booyah><sticker-sorry>",
			expected: false,
		},
		{ why: "an unknown sticker", contents: "<sticker-gone>", expected: false },
		{ why: "a custom sticker", contents: "<sticker-12>", expected: true },
		{
			why: "a custom and a built-in sticker",
			contents: "<sticker-12><sticker-booyah>",
			expected: false,
		},
		{
			why: "a malformed custom id",
			contents: "<sticker-012>",
			expected: false,
		},
	])("$why", ({ contents, expected }) => {
		expect(Stickers.hasValid(contents)).toBe(expected);
	});
});

describe("Stickers.activeQuery", () => {
	test.each([
		{
			why: "just the +",
			text: "+",
			caret: 1,
			expected: { query: "", start: 0 },
		},
		{
			why: "a partial name after a space",
			text: "nice +bo",
			caret: 8,
			expected: { query: "bo", start: 5 },
		},
		{ why: "a sum", text: "1+1", caret: 3, expected: null },
		{ why: "a space after the name", text: "+gg ", caret: 4, expected: null },
	])("$why", ({ text, caret, expected }) => {
		expect(Stickers.activeQuery(text, caret)).toEqual(expected);
	});
});

describe("Stickers.suggestions", () => {
	test("lists the stickers whose name contains the query", () => {
		expect(
			Stickers.suggestions("OO", []).map(({ sticker }) => sticker.id),
		).toEqual(["booyah"]);
	});

	test("lists matching custom stickers before the built-in ones", () => {
		const customStickers = [
			{ id: 1, name: "Booyah!!" },
			{ id: 2, name: "GG" },
		];

		expect(
			Stickers.suggestions("booy", customStickers).map(({ type, sticker }) => [
				type,
				sticker.id,
			]),
		).toEqual([
			["custom", 1],
			["builtIn", "booyah"],
		]);
	});

	test("lists at most eight, custom stickers first", () => {
		const customStickers = [
			{ id: 1, name: "Booyah!!" },
			{ id: 2, name: "GG" },
		];

		const suggestions = Stickers.suggestions("", customStickers);

		expect(suggestions).toHaveLength(8);
		expect(suggestions.slice(0, 2).map(({ type }) => type)).toEqual([
			"custom",
			"custom",
		]);
	});
});
