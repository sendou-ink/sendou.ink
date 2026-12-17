import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/persisted-state/persisted-state-test-utils";
import { recentWeaponsPersisted } from "./global-search-persisted";

describe("recentWeaponsPersisted", () => {
	test("round-trips", () => {
		assertRoundTrips(recentWeaponsPersisted, [[], [0, 10, 8000]]);
	});

	test("malformed values decode to the default", () => {
		assertDecodesToDefault(recentWeaponsPersisted, ["not json", "[99999]"]);
	});
});
