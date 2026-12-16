import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { ADMIN_TABS } from "./admin-constants";
import { adminSearchParams } from "./admin-search-params";

describe("adminSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(adminSearchParams, {
			tab: [...ADMIN_TABS],
			friendCode: ["1234-5678-9012", "SW-1234-5678-9012", "123456789012"],
			chatCustomImage: [1, 12],
			modLogMonth: ["2026-12", "2024-01"],
			modLogPage: [1, 5],
		});
	});

	test("garbage decodes to default", () => {
		assertDecodesToDefault(adminSearchParams, "tab", [["TOOLS"], [""]]);
		assertDecodesToDefault(adminSearchParams, "friendCode", [
			["not-a-friend-code"],
			["1234-5678"],
		]);
		assertDecodesToDefault(adminSearchParams, "chatCustomImage", [
			["0"],
			["-1"],
			["1.5"],
			["abc"],
		]);
		assertDecodesToDefault(adminSearchParams, "modLogMonth", [
			["2026-13"],
			["2026-1"],
			["december"],
		]);
	});
});
