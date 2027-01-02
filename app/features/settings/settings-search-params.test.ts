import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { settingsSearchParams } from "./settings-search-params";

describe("settingsSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(settingsSearchParams, {
			tab: [
				null,
				"profile",
				"widgets",
				"user-card",
				"match-profile",
				"preferences",
				"locale",
				"theme",
				"sounds",
				"chat",
			],
			returnTo: ["/u/sendou", "/plans?weapon=1"],
		});
	});

	test("malformed values decode to defaults", () => {
		assertDecodesToDefault(settingsSearchParams, "tab", [["garbage"]]);
	});

	test("unsafe redirect targets decode to default", () => {
		assertDecodesToDefault(settingsSearchParams, "returnTo", [
			["https://evil.example"],
			["//evil.example"],
			["/\\evil.example"],
			["/\t/evil.example"],
			["/\r/evil.example"],
			["/\n/evil.example"],
			["evil"],
		]);
	});
});
