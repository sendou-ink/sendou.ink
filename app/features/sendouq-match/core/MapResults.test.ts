import { describe, expect, test } from "vitest";
import * as MapResults from "./MapResults";

const results: MapResults.MapResult[] = [
	{ mode: "SZ", stageId: 1, wins: 2, losses: 1 },
	{ mode: "TC", stageId: 1, wins: 0, losses: 3 },
	{ mode: "SZ", stageId: 2, wins: 4, losses: 0 },
];

describe("MapResults.merge", () => {
	test("adds up records of the same mode and stage only", () => {
		const merged = MapResults.merge([
			...results,
			{ mode: "SZ", stageId: 1, wins: 1, losses: 5 },
		]);

		expect(merged).toHaveLength(3);
		expect(merged).toContainEqual({
			mode: "SZ",
			stageId: 1,
			wins: 3,
			losses: 6,
		});
		expect(merged).toContainEqual(results[1]);
		expect(merged).toContainEqual(results[2]);
	});
});

describe("MapResults.total", () => {
	test("sums every record", () => {
		expect(MapResults.total(results)).toEqual({ wins: 6, losses: 4 });
	});

	test("is empty without records", () => {
		expect(MapResults.total([])).toEqual({ wins: 0, losses: 0 });
	});
});

describe("MapResults.byStage", () => {
	test("keeps the modes of a stage together", () => {
		expect(MapResults.byStage(results)).toEqual({
			1: { SZ: { wins: 2, losses: 1 }, TC: { wins: 0, losses: 3 } },
			2: { SZ: { wins: 4, losses: 0 } },
		});
	});
});
