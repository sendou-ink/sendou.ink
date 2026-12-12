import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import {
	helpdeskInboxSearchParams,
	helpdeskNewSearchParams,
} from "./helpdesk-search-params";

describe("helpdeskNewSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(helpdeskNewSearchParams, {
			step: ["CATEGORY", "REPORT_USER"],
			category: [null, "REQUEST_ROLE", "ADD_PLAYER", "OTHER"],
		});
	});

	test("decodes garbage to defaults", () => {
		assertDecodesToDefault(helpdeskNewSearchParams, "step", [["NOPE"], [""]]);
		assertDecodesToDefault(helpdeskNewSearchParams, "category", [
			["NOT_A_CATEGORY"],
			[""],
		]);
	});
});

describe("helpdeskInboxSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(helpdeskInboxSearchParams, {
			status: ["OPEN", "ASSIGNED", "RESOLVED"],
			category: [null, "BUG_REPORT", "CHECK_IN_PROBLEM", "OTHER"],
			post: [null, 1, 1234],
		});
	});

	test("decodes garbage to defaults", () => {
		assertDecodesToDefault(helpdeskInboxSearchParams, "status", [
			["CLOSED"],
			[""],
		]);
		assertDecodesToDefault(helpdeskInboxSearchParams, "category", [["NOPE"]]);
		assertDecodesToDefault(helpdeskInboxSearchParams, "post", [
			["abc"],
			["0"],
			["1.5"],
		]);
	});
});
