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
	] as const)("$why", ({ map, key }) => {
		expect(PlanMap.keyOf(map)).toBe(key);
		expect(PlanMap.parseKey(key)).toEqual(map);
	});
});

describe("PlanMap.parseKey", () => {
	test.each(["0-XX", "99-SZ", "0-SZ-high-tide", ""])("rejects %s", (key) => {
		expect(PlanMap.parseKey(key)).toBeNull();
	});
});

describe("PlanMap.allKeys", () => {
	test("is every stage in every mode plus Mahi-Mahi Resort's low tide", () => {
		const keys = PlanMap.allKeys();

		expect(keys).toHaveLength(25 * 5 + 5);
		expect(keys).toContain("7-CB-low-tide");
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
});

describe("map data files", () => {
	test.each(Object.entries(mapDataFiles))("%s is valid", (path, data) => {
		const key = path.match(/([^/]+)\.json$/)![1];

		expect(PlanMap.parseKey(key)).not.toBeNull();
		expect(v.safeParse(PlanMap.MAP_DATA_SCHEMA, data).issues).toBeUndefined();
	});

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
