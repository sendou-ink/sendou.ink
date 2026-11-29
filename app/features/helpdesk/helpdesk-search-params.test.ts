import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/search-params/search-params-test-utils";
import { helpdeskNewSearchParams } from "./helpdesk-search-params";

describe("helpdeskNewSearchParams", () => {
	test("round-trips", () => {
		assertRoundTrips(helpdeskNewSearchParams, {
			step: ["READ", "CATEGORY", "REPORT_USER"],
			category: [null, "REQUEST_ROLE", "OTHER"],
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
