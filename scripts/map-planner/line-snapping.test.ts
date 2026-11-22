import { describe, expect, test } from "vitest";
import { snapToEdges } from "./line-snapping";

type Point = [number, number];

/** A map filling y ≥ 100 (its top edge horizontal, anti-aliased over a pixel), the backdrop above it. */
const MAP_TOP = 100;
const options = {
	backdropDistance: ([, y]: Point) =>
		2 + 58 * Math.min(Math.max(y - MAP_TOP + 0.5, 0), 1),
	isInside: ([, y]: Point) => y >= MAP_TOP,
};

describe("snapToEdges", () => {
	test("moves a straight run that is a little off onto the map's edge", () => {
		const square: Point[] = [
			[0, 102],
			[60, 101.5],
			[60, 160],
			[0, 160],
		];

		const [first, second] = snapToEdges(square, options);

		expect(Math.abs(first[1] - MAP_TOP)).toBeLessThanOrEqual(0.25);
		expect(Math.abs(second[1] - MAP_TOP)).toBeLessThanOrEqual(0.25);
	});

	test("leaves a run alone when no line near it has backdrop outside and map inside", () => {
		const polygon: Point[] = [
			[0, 40],
			[60, 40],
			[60, 60],
			[0, 60],
		];

		expect(snapToEdges(polygon, options)).toEqual(polygon);
	});
});
