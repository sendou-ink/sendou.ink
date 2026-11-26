import { describe, expect, test } from "vitest";
import * as PlanDocument from "./core/PlanDocument";
import * as PlanEncoding from "./core/PlanEncoding";
import { plansSearchParams } from "./plans-search-params";
import { planLinkPath } from "./plans-urls";
import { planOf, typicalPlan } from "./tests/fixtures";

describe("planLinkPath", () => {
	test("links to the planner with the plan in it, every tab", () => {
		const plan = planOf(
			typicalPlan(),
			PlanDocument.empty({ stageId: 3, mode: "TC" }),
		);
		const path = planLinkPath(plan);

		const params = plansSearchParams.parse(
			new URL(path!, "https://sendou.ink"),
		);
		expect(PlanEncoding.fromUrlParam(params.plan!)).toEqual({
			ok: true,
			plan,
		});
	});

	test("is null for a plan whose tabs together are too big for a link", () => {
		let seed = 1;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed % 1000;
		};
		const board = () => {
			const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
			plan.drawings = Array.from({ length: 30 }, (_, index) => ({
				id: `stroke${index}`,
				type: "stroke",
				color: "#ffffff",
				size: "M",
				points: Array.from(
					{ length: 30 },
					(): PlanDocument.Point => [random(), random()],
				),
			}));
			return plan;
		};

		expect(planLinkPath(planOf(board()))).not.toBeNull();
		expect(planLinkPath(planOf(board(), board(), board(), board()))).toBeNull();
	});
});
