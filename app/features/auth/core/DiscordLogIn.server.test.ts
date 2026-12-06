import { describe, expect, test } from "vitest";
import * as DiscordLogIn from "./DiscordLogIn.server";

describe("DiscordLogIn.defaultName", () => {
	test.each([
		{ why: "display name", displayName: "Sendou", expected: "Sendou" },
		{ why: "no display name", displayName: null, expected: "sendou" },
		{ why: "only a bidi mark", displayName: "\u061C", expected: "sendou" },
		{
			why: "trailing invisible vowel",
			displayName: "Mike\u17B5",
			expected: "Mike",
		},
	])(
		"shows the name a user is known by ($why)",
		({ displayName, expected }) => {
			expect(DiscordLogIn.defaultName({ displayName, handle: "sendou" })).toBe(
				expected,
			);
		},
	);
});
