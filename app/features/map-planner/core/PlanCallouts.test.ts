import * as v from "valibot";
import { describe, expect, test } from "vitest";
import { stageIds, stagesObj } from "~/modules/in-game-lists/stage-ids";
import * as PlanCallouts from "./PlanCallouts";
import * as PlanMap from "./PlanMap";

const calloutFiles = import.meta.glob<unknown>("../callouts/*.json", {
	eager: true,
	import: "default",
});

describe("PlanCallouts.inMode", () => {
	const callouts: PlanCallouts.Callout[] = [
		{ text: "MID", at: [960, 540] },
		{ text: "SPONGE", at: [800, 600], modes: ["SZ", "TC"] },
	];

	test.each([
		{ mode: "SZ", texts: ["MID", "SPONGE"] },
		{ mode: "RM", texts: ["MID"] },
	] as const)("$mode shows $texts", ({ mode, texts }) => {
		expect(
			PlanCallouts.inMode(callouts, mode).map((callout) => callout.text),
		).toEqual(texts);
	});
});

describe("PlanCallouts.hasCallouts", () => {
	test("is false for a stage the community has no callouts of yet", () => {
		expect(PlanCallouts.hasCallouts(stagesObj.URCHIN_UNDERPASS)).toBe(false);
		expect(PlanCallouts.hasCallouts(stagesObj.STURGEON_SHIPYARD)).toBe(true);
	});
});

describe("PlanCallouts.load", () => {
	test("loads a stage's callouts, none for a stage without any", async () => {
		const callouts = await PlanCallouts.load(stagesObj.STURGEON_SHIPYARD);

		expect(callouts.map((callout) => callout.text)).toContain("SPAWN");
		expect(await PlanCallouts.load(stagesObj.URCHIN_UNDERPASS)).toEqual([]);
	});
});

describe("callout files", () => {
	test.each(Object.entries(calloutFiles))("%s is valid", (path, data) => {
		const stageId = Number(path.match(/(\d+)\.json$/)![1]);
		const parsed = v.safeParse(PlanCallouts.CALLOUTS_SCHEMA, data);

		expect(stageIds).toContain(stageId);
		expect(parsed.issues).toBeUndefined();
	});

	test.each(Object.entries(calloutFiles))(
		"every callout of %s is on the stage's map",
		(path, data) => {
			const stageId = Number(
				path.match(/(\d+)\.json$/)![1],
			) as (typeof stageIds)[number];
			const bounds = PlanMap.boundsOf(PlanMap.keyOf({ stageId, mode: "SZ" }));

			for (const callout of v.parse(PlanCallouts.CALLOUTS_SCHEMA, data)) {
				expect(callout.at[0], callout.text).toBeGreaterThan(bounds.x);
				expect(callout.at[0], callout.text).toBeLessThan(
					bounds.x + bounds.width,
				);
				expect(callout.at[1], callout.text).toBeGreaterThan(bounds.y);
				expect(callout.at[1], callout.text).toBeLessThan(
					bounds.y + bounds.height,
				);
			}
		},
	);
});
