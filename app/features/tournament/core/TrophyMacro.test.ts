import { describe, expect, test } from "vitest";
import * as TrophyMacro from "./TrophyMacro";

describe("TrophyMacro.isUsedIn", () => {
	test.each([
		{
			why: "self-closing",
			description: "Prize:\n\n<trophy />",
			expected: true,
		},
		{ why: "no space", description: "<trophy/>", expected: true },
		{ why: "open tag", description: "<trophy>", expected: true },
		{ why: "upper case", description: "<Trophy />", expected: true },
		{ why: "inline", description: "Win <trophy /> today", expected: true },
		{ why: "no macro", description: "Win a trophy today", expected: false },
		{
			why: "other tag",
			description: "<trophyroom />",
			expected: false,
		},
		{
			why: "only in inline code",
			description: "Write `<trophy />` to show it",
			expected: false,
		},
		{
			why: "only in a code block",
			description: "```\n<trophy />\n```",
			expected: false,
		},
		{
			why: "after inline code",
			description: "`code` and <trophy />",
			expected: true,
		},
	])("$why", ({ description, expected }) => {
		expect(TrophyMacro.isUsedIn(description)).toBe(expected);
	});
});

describe("TrophyMacro.asBlocks", () => {
	test.each([
		{
			why: "inline macro",
			description: "Win <trophy /> today",
			expected: "Win \n\n<trophy />\n\n today",
		},
		{
			why: "open and close tag",
			description: "<trophy></trophy>",
			expected: "\n\n<trophy />\n\n",
		},
		{
			why: "macro in inline code",
			description: "Write `<trophy />` and <trophy>",
			expected: "Write `<trophy />` and \n\n<trophy />\n\n",
		},
		{
			why: "no macro",
			description: "# Prizes\n\nBadges",
			expected: "# Prizes\n\nBadges",
		},
	])("$why", ({ description, expected }) => {
		expect(TrophyMacro.asBlocks(description)).toBe(expected);
	});
});
