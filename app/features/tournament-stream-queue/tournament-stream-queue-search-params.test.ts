import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { upcomingMatchesSearchParams } from "./tournament-stream-queue-search-params";

describe("upcomingMatchesSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(upcomingMatchesSearchParams, {
			sort: ["playOrder", "eta", "closeness", "seedQuality"],
			round: [null, "0:winners:2", "bracket-1", "2:3"],
			team: ["", "Team Olive", "ü & – x"],
			all: [false, true],
		});
	});

	test("malformed values decode to defaults", () => {
		assertDecodesToDefault(upcomingMatchesSearchParams, "sort", [["garbage"]]);
		assertDecodesToDefault(upcomingMatchesSearchParams, "team", [
			["x".repeat(101)],
		]);
	});
});
