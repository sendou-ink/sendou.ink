import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { mapNotesSearchParams } from "./map-notes-search-params";

describe("mapNotesSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(mapNotesSearchParams, {
			stage: [0, 7, 24],
		});
	});

	test("malformed values decode to defaults", () => {
		assertDecodesToDefault(mapNotesSearchParams, "stage", [["-1"], ["a"]]);
	});
});
