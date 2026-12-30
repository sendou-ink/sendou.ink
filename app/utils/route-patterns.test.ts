import { describe, expect, test } from "vitest";
import {
	leafPatternMatch,
	matchPattern,
	patternParams,
} from "./route-patterns";

describe("patternParams", () => {
	test.each([
		{
			why: "leaves out the params of the pages below",
			pattern: "/to/:id",
			params: { id: "5", mid: "7" },
			expected: { id: "5" },
		},
		{
			why: "leaves out a missing optional param",
			pattern: "/translate/:language?",
			params: { language: undefined },
			expected: {},
		},
		{
			why: "names none for a pattern without params",
			pattern: "/builds",
			params: { id: "5" },
			expected: {},
		},
	])("$why", ({ pattern, params, expected }) => {
		expect(patternParams(pattern, params)).toEqual(expected);
	});
});

describe("matchPattern", () => {
	test.each([
		{ why: "decodes a param", pathname: "/u/s%C3%A4", id: "sä" },
		{ why: "keeps a stray percent sign", pathname: "/u/100%", id: "100%" },
		{ why: "keeps invalid encoding", pathname: "/u/%E0%A4%A", id: "%E0%A4%A" },
	])("$why", ({ pathname, id }) => {
		expect(matchPattern("/u/:id", pathname)).toEqual({ id });
	});
});

describe("matchPattern casing", () => {
	test("matches in any case, keeping the param's", () => {
		expect(matchPattern("/to/:id/subs", "/To/AbC/Subs")).toEqual({ id: "AbC" });
	});
});

describe("leafPatternMatch", () => {
	test("picks the most specific pattern whatever their order", () => {
		const patterns = ["*", "/to/:id", "/to/new"];

		expect(leafPatternMatch(patterns, "/to/new")?.pattern).toBe("/to/new");
		expect(leafPatternMatch(patterns, "/to/5")?.pattern).toBe("/to/:id");
		expect(patterns).toEqual(["*", "/to/:id", "/to/new"]);
	});

	test.each([
		{ why: "the root", pathname: "/", expected: "/" },
		{ why: "another case", pathname: "/To/5", expected: "/to/:id" },
		{ why: "a trailing slash", pathname: "/to/", expected: "/to" },
		{
			why: "a param first when no literal pattern fits",
			pathname: "/to/5/unknown",
			expected: "/:section/:id/:page",
		},
		{
			why: "a param first",
			pathname: "/x/5/y",
			expected: "/:section/:id/:page",
		},
		{ why: "the catch-all", pathname: "/unknown", expected: "*" },
	])("matches $why", ({ pathname, expected }) => {
		const patterns = ["*", "/", "/:section/:id/:page", "/to", "/to/:id"];

		expect(leafPatternMatch(patterns, pathname)?.pattern).toBe(expected);
	});

	test("returns null when no pattern matches", () => {
		expect(leafPatternMatch(["/to/:id", "/u/:id"], "/to")).toBeNull();
		expect(leafPatternMatch(["/to/:id", "/u/:id"], "/x/5")).toBeNull();
	});
});
