import * as v from "valibot";
import { describe, expect, test } from "vitest";
import cutouts from "../map-cutouts.json";
import { MAP_SIZE } from "./PlanDocument";
import * as PlanMap from "./PlanMap";

const mapDataFiles = import.meta.glob<unknown>("../maps/*.json", {
	eager: true,
	import: "default",
});

describe("PlanMap.keyOf", () => {
	test.each([
		{ why: "standard layout", map: { stageId: 0, mode: "SZ" }, key: "0-SZ" },
		{
			why: "low tide",
			map: { stageId: 7, mode: "TC", variant: "lowTide" },
			key: "7-TC-low-tide",
		},
		{
			why: "bridges moved",
			map: { stageId: 11, mode: "RM", variant: "bridgesMoved" },
			key: "11-RM-bridges-moved",
		},
		{
			why: "doors mid-turn",
			map: { stageId: 6, mode: "TW", variant: "midTurn" },
			key: "6-TW-mid-turn",
		},
		{
			why: "doors turned",
			map: { stageId: 6, mode: "CB", variant: "turned" },
			key: "6-CB-turned",
		},
		{
			why: "propellers moved",
			map: { stageId: 22, mode: "TC", variant: "propellersMoved" },
			key: "22-TC-propellers-moved",
		},
		{
			why: "the middle on the left",
			map: { stageId: 20, mode: "SZ", variant: "centreLeft" },
			key: "20-SZ-centre-left",
		},
	] as const)("$why", ({ map, key }) => {
		expect(PlanMap.keyOf(map)).toBe(key);
		expect(PlanMap.parseKey(key)).toEqual(map);
	});
});

describe("PlanMap.parseKey", () => {
	test.each([
		"0-XX",
		"99-SZ",
		"0-SZ-high-tide",
		"0-SZ-low-tide",
		"7-SZ-mid-turn",
		"20-TW-centre-left",
		"",
	])("rejects %s", (key) => {
		expect(PlanMap.parseKey(key)).toBeNull();
	});
});

describe("PlanMap.allKeys", () => {
	test("is every stage in every mode plus the variants of the stages that change during a game", () => {
		const keys = PlanMap.allKeys();

		// five variants of every mode, two of Splat Zones only
		expect(keys).toHaveLength(25 * 5 + 5 * 5 + 2);
		expect(keys).toContain("22-RM-propellers-moved");
		expect(keys).toContain("20-SZ-centre-right");
		expect(keys).toContain("6-CB-turned");
		expect(keys).toContain("7-CB-low-tide");
		expect(keys).toContain("11-CB-bridges-moved");
		expect(keys).toContain("6-CB-mid-turn");
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe("PlanMap.boundsOf", () => {
	test("is shared by the modes of a stage, around each mode's cutout", () => {
		const bounds = PlanMap.boundsOf("10-TW");
		expect(PlanMap.boundsOf("10-RM")).toEqual(bounds);

		for (const key of ["10-TW", "10-RM"] as const) {
			const cutout = PlanMap.cutoutOf(key)!;
			expect(cutout.x).toBeGreaterThanOrEqual(bounds.x);
			expect(cutout.x + cutout.width).toBeLessThanOrEqual(
				bounds.x + bounds.width,
			);
		}
	});

	test("is shared by the layout variants of a stage too", () => {
		expect(PlanMap.boundsOf("7-SZ-low-tide")).toEqual(PlanMap.boundsOf("7-SZ"));
	});

	test("is the whole render for a blank map", () => {
		const blankKey = PlanMap.keyOfPlan({
			stageId: null,
			objective: { mode: "SZ", zones: {} },
		});

		expect(PlanMap.boundsOf(blankKey)).toEqual({
			x: 0,
			y: 0,
			width: 1920,
			height: 1080,
		});
		expect(PlanMap.cutoutOf(blankKey)).toBeNull();
		expect(PlanMap.parseKey(blankKey)).toBeNull();
	});
});

describe("PlanMap.variantsOf", () => {
	test.each([
		{ stageId: 7, mode: "TW", variants: ["lowTide"] },
		{ stageId: 11, mode: "RM", variants: ["bridgesMoved"] },
		{ stageId: 6, mode: "CB", variants: ["midTurn", "turned"] },
		{ stageId: 22, mode: "TC", variants: ["propellersMoved"] },
		{ stageId: 20, mode: "SZ", variants: ["centreLeft", "centreRight"] },
		{ stageId: 20, mode: "TW", variants: [] },
		{ stageId: 0, mode: "SZ", variants: [] },
		{ stageId: null, mode: "SZ", variants: [] },
	] as const)(
		"stage $stageId has $variants in $mode",
		({ stageId, mode, variants }) => {
			expect(PlanMap.variantsOf(stageId, mode)).toEqual(variants);
		},
	);
});

describe("map data files", () => {
	test.each(Object.entries(mapDataFiles))("%s is valid", (path, data) => {
		const key = path.match(/([^/]+)\.json$/)![1];

		expect(PlanMap.parseKey(key)).not.toBeNull();
		expect(v.safeParse(PlanMap.MAP_DATA_SCHEMA, data).issues).toBeUndefined();
	});

	test.each(Object.entries(mapDataFiles))(
		"scale of %s is its projection's",
		(path, data) => {
			const key = PlanMap.parseKey(path.match(/([^/]+)\.json$/)![1]);
			const { projection } = v.parse(PlanMap.MAP_DATA_SCHEMA, data);

			expect(PlanMap.scaleOf(PlanMap.keyOf(key!))).toBe(projection?.scale);
		},
	);

	test.each(Object.entries(cutouts))(
		"cutout of %s is inside the render",
		(key, cutout) => {
			const [x, y, width, height] = cutout;

			expect(PlanMap.parseKey(key)).not.toBeNull();
			expect(x).toBeGreaterThanOrEqual(0);
			expect(y).toBeGreaterThanOrEqual(0);
			expect(x + width).toBeLessThanOrEqual(MAP_SIZE.width);
			expect(y + height).toBeLessThanOrEqual(MAP_SIZE.height);
		},
	);
});
