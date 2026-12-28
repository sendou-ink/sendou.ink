import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import {
	tournamentJoinSearchParams,
	tournamentTeamsSearchParams,
} from "./tournament-search-params";

describe("tournamentJoinSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(tournamentJoinSearchParams, {
			code: ["abc123XYZ", "F3-9_xyz"],
		});
	});
});

describe("tournamentTeamsSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(tournamentTeamsSearchParams, {
			page: [1, 2, 17],
		});
	});

	test("decodes garbage to defaults", () => {
		assertDecodesToDefault(tournamentTeamsSearchParams, "page", [
			["0"],
			["abc"],
		]);
	});
});
