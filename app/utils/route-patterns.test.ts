import { describe, expect, test } from "vitest";
import { patternParams } from "./route-patterns";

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
