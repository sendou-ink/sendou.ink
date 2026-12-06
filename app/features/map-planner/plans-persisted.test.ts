import { describe, test } from "vitest";
import {
	assertDecodesToDefault,
	assertRoundTrips,
} from "~/modules/persisted-state/persisted-state-test-utils";
import * as PlanEncoding from "./core/PlanEncoding";
import { autosavedPlanPersisted } from "./plans-persisted";
import { planOf, typicalPlan } from "./tests/fixtures";

describe("autosavedPlanPersisted", () => {
	test("round-trips", () => {
		assertRoundTrips(autosavedPlanPersisted, [
			null,
			PlanEncoding.encode(planOf(typicalPlan())),
		]);
	});

	test("malformed values decode to the default", () => {
		assertDecodesToDefault(autosavedPlanPersisted, ["1", "[]"]);
	});
});
