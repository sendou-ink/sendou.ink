import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { tournamentLfgSearchParams } from "./tournament-lfg-search-params";

describe("tournamentLfgSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(tournamentLfgSearchParams, {
			weapons: [[], [0], [0, 10, 4001]],
			plusTier: [null, 1, 3],
			minDiv: [null, "X", "11"],
			maxDiv: [null, "1"],
			minCurrentTier: [null, "GOLD"],
			maxCurrentTier: [null, "LEVIATHAN"],
			minPeakTier: [null, "IRON"],
			maxPeakTier: [null, "DIAMOND"],
			matchMode: ["ALL", "ANY"],
		});
	});

	test("decodes garbage to defaults", () => {
		assertDecodesToDefault(tournamentLfgSearchParams, "plusTier", [
			["0"],
			["4"],
		]);
		assertDecodesToDefault(tournamentLfgSearchParams, "minDiv", [
			["12"],
			["x"],
		]);
		assertDecodesToDefault(tournamentLfgSearchParams, "minCurrentTier", [
			["gold"],
		]);
		assertDecodesToDefault(tournamentLfgSearchParams, "matchMode", [["SOME"]]);
	});
});
