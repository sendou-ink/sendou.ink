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

describe("DiscordLogIn.returnToCookieHeader", () => {
	test("remembers a page path", async () => {
		const header = await DiscordLogIn.returnToCookieHeader("/to/1/teams");
		const request = new Request("https://sendou.ink/auth/callback", {
			headers: { Cookie: header.split(";")[0] },
		});

		expect(await DiscordLogIn.returnToFromCookie(request)).toBe("/to/1/teams");
	});

	test("clears the cookie for a path too long to fit it", async () => {
		const header = await DiscordLogIn.returnToCookieHeader(
			`/tier-list-maker?state=${"a".repeat(2000)}`,
		);

		expect(header).toContain("Max-Age=0");
	});
});
