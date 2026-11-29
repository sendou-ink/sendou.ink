import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/persisted-state/persisted-state-test-utils";
import { dismissedOtherActivitiesPersisted } from "./q-persisted";

describe("dismissedOtherActivitiesPersisted", () => {
	test("round-trips", () => {
		assertRoundTrips(dismissedOtherActivitiesPersisted, [
			[],
			["lobby-1", "scrim-2", "tournament-3"],
		]);
	});

	test("malformed values decode to the default", () => {
		assertDecodesToDefault(dismissedOtherActivitiesPersisted, [
			"lobby-1",
			"[1, 2]",
		]);
	});
});
