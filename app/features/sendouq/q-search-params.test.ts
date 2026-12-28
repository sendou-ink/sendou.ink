import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { qLookingSearchParams, qSearchParams } from "./q-search-params";

describe("qSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(qSearchParams, {
			join: [null, "abc123", "1BFXar-zY"],
		});
	});
});

describe("qLookingSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(qLookingSearchParams, {
			preview: [false, true],
			joining: [false, true],
		});
	});

	test("malformed values decode to defaults", () => {
		assertDecodesToDefault(qLookingSearchParams, "preview", [["1"], ["yes"]]);
		assertDecodesToDefault(qLookingSearchParams, "joining", [["1"], ["TRUE"]]);
	});
});
