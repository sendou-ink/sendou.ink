import { describe, expect, test } from "vitest";
import * as Mentions from "./Mentions";

const USERS = [
	{ id: 1, username: "Bob" },
	{ id: 2, username: "Bobby" },
	{ id: 3, username: "Ana Banana" },
];

describe("Mentions.encode", () => {
	test.each([
		{ why: "a typed name", text: "hi @Bob", expected: "hi <mention-1>" },
		{
			why: "names match case-insensitively",
			text: "@bob gg",
			expected: "<mention-1> gg",
		},
		{
			why: "the longest matching name wins",
			text: "@Bobby ready?",
			expected: "<mention-2> ready?",
		},
		{
			why: "names with spaces",
			text: "@Ana Banana pick",
			expected: "<mention-3> pick",
		},
		{
			why: "punctuation right after the name",
			text: "@Bob, @Bobby!",
			expected: "<mention-1>, <mention-2>!",
		},
		{
			why: "a name continuing into more word characters stays text",
			text: "@Bobbert",
			expected: "@Bobbert",
		},
		{
			why: "an @ glued to a word before it stays text",
			text: "mail@Bob",
			expected: "mail@Bob",
		},
		{
			why: "an unknown name stays text",
			text: "@Carol hi",
			expected: "@Carol hi",
		},
		{ why: "a lone @", text: "@ @", expected: "@ @" },
	])("$why", ({ text, expected }) => {
		expect(Mentions.encode(text, USERS)).toBe(expected);
	});

	test("users sharing a name get the first one", () => {
		expect(
			Mentions.encode("@Bob", [
				{ id: 1, username: "Bob" },
				{ id: 4, username: "Bob" },
			]),
		).toBe("<mention-1>");
	});

	test("leaves existing tokens alone", () => {
		expect(Mentions.encode("<mention-2> @Bob", USERS)).toBe(
			"<mention-2> <mention-1>",
		);
	});
});

describe("Mentions.completedAt", () => {
	test.each([
		{
			why: "a name closed by a space",
			text: "hi @Bobby ",
			expected: { start: 3, userId: 2 },
		},
		{
			why: "a name closed by punctuation",
			text: "@bob,",
			expected: { start: 0, userId: 1 },
		},
		{
			why: "a name with a space, closed",
			text: "@Ana Banana!",
			expected: { start: 0, userId: 3 },
		},
		{
			why: "a name that could still grow into a longer one",
			text: "@Ana ",
			expected: null,
		},
		{ why: "a name not closed yet", text: "@Bob", expected: null },
		{
			why: "a name continued by a word character",
			text: "@Bobb",
			expected: null,
		},
		{ why: "an @ glued to a word", text: "mail@Bob ", expected: null },
		{ why: "an unknown name", text: "@Carol ", expected: null },
		{ why: "a lone @", text: "@ ", expected: null },
	])("$why", ({ text, expected }) => {
		expect(Mentions.completedAt(text, text.length, USERS)).toEqual(expected);
	});

	test("only looks before the caret", () => {
		expect(Mentions.completedAt("@Bob and more", 5, USERS)).toEqual({
			start: 0,
			userId: 1,
		});
	});
});

describe("Mentions.split", () => {
	test("splits text and mention tokens in order", () => {
		expect(Mentions.split("hi <mention-1> and <mention-22>!")).toEqual([
			{ type: "text", text: "hi " },
			{ type: "mention", userId: 1 },
			{ type: "text", text: " and " },
			{ type: "mention", userId: 22 },
			{ type: "text", text: "!" },
		]);
	});

	test.each([
		["plain text", "no mentions here"],
		["a malformed token", "<mention-abc>"],
	])("keeps %s as one text part", (_why, contents) => {
		expect(Mentions.split(contents)).toEqual([
			{ type: "text", text: contents },
		]);
	});
});

describe("Mentions.mentionsUser", () => {
	test.each([
		{ why: "mentioned", contents: "hi <mention-1>", userId: 1, expected: true },
		{
			why: "another id sharing a prefix",
			contents: "hi <mention-12>",
			userId: 1,
			expected: false,
		},
	])("$why", ({ contents, userId, expected }) => {
		expect(Mentions.mentionsUser(contents, userId)).toBe(expected);
	});
});

describe("Mentions.visibleLength", () => {
	test.each([
		{ why: "plain text", contents: "hello", expected: 5 },
		{ why: "a token counts as one", contents: "hi <mention-123>", expected: 4 },
	])("$why", ({ contents, expected }) => {
		expect(Mentions.visibleLength(contents)).toBe(expected);
	});
});

describe("Mentions.suggestions", () => {
	const users = [
		{ username: "Mobob" },
		{ username: "Bobby" },
		{ username: "Ana" },
		{ username: "bob" },
	];

	test.each([
		{
			why: "names starting with the query come first",
			query: "bob",
			expected: ["Bobby", "bob", "Mobob"],
		},
		{
			why: "an empty query lists everyone",
			query: "",
			expected: ["Mobob", "Bobby", "Ana", "bob"],
		},
		{ why: "no match", query: "zzz", expected: [] },
	])("$why", ({ query, expected }) => {
		expect(
			Mentions.suggestions(users, query).map((user) => user.username),
		).toEqual(expected);
	});

	test("lists at most eight", () => {
		const many = Array.from({ length: 10 }, (_, i) => ({
			username: `User${i}`,
		}));

		expect(Mentions.suggestions(many, "user")).toHaveLength(8);
	});
});

describe("Mentions.activeQuery", () => {
	test.each([
		{
			why: "just the @",
			text: "@",
			caret: 1,
			expected: { query: "", start: 0 },
		},
		{
			why: "a partial name after a space",
			text: "gg @Bo",
			caret: 6,
			expected: { query: "Bo", start: 3 },
		},
		{
			why: "the caret in the middle of the text",
			text: "@Bo there",
			caret: 3,
			expected: { query: "Bo", start: 0 },
		},
		{ why: "a space after the name", text: "@Bob ", caret: 5, expected: null },
		{ why: "an email address", text: "mail@Bo", caret: 7, expected: null },
		{ why: "no @", text: "hello", caret: 5, expected: null },
	])("$why", ({ text, caret, expected }) => {
		expect(Mentions.activeQuery(text, caret)).toEqual(expected);
	});
});
