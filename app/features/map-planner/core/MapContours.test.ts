import { describe, expect, test } from "vitest";
import * as MapContours from "./MapContours";
import type { Point } from "./PlanDocument";

const WIDTH = 60;
const HEIGHT = 40;

describe("MapContours.isoContours", () => {
	test("traces a filled rectangle as one closed line around its pixels", () => {
		const loops = MapContours.isoContours(
			rectangles([{ left: 10, top: 8, right: 40, bottom: 30 }]),
			WIDTH,
			HEIGHT,
			0.5,
		);

		expect(loops).toHaveLength(1);
		expect(boundsOf(loops[0])).toEqual({
			left: 10,
			top: 8,
			right: 40,
			bottom: 30,
		});
	});

	test("traces a hole as a line of its own, the longer outer line first", () => {
		const field = rectangles([{ left: 5, top: 5, right: 55, bottom: 35 }]);
		for (let y = 12; y < 28; y++) {
			for (let x = 20; x < 40; x++) field[y * WIDTH + x] = 0;
		}

		const loops = MapContours.isoContours(field, WIDTH, HEIGHT, 0.5);

		expect(loops).toHaveLength(2);
		expect(loops[0].length).toBeGreaterThan(loops[1].length);
		expect(boundsOf(loops[1])).toEqual({
			left: 20,
			top: 12,
			right: 40,
			bottom: 28,
		});
	});

	test("leaves out specks", () => {
		expect(
			MapContours.isoContours(
				rectangles([{ left: 10, top: 10, right: 13, bottom: 13 }]),
				WIDTH,
				HEIGHT,
				0.5,
			),
		).toEqual([]);
	});
});

describe("MapContours.simplifyClosed", () => {
	test("keeps the corners of a traced rectangle and little else", () => {
		const [loop] = MapContours.isoContours(
			rectangles([{ left: 10, top: 8, right: 40, bottom: 30 }]),
			WIDTH,
			HEIGHT,
			0.5,
		);

		const simplified = MapContours.simplifyClosed(loop, 0.75);

		expect(simplified.length).toBeLessThanOrEqual(8);
		expect(boundsOf(simplified)).toEqual(boundsOf(loop));
	});

	test("leaves a line of four points or fewer as it is", () => {
		const triangle: Point[] = [
			[0, 0],
			[10, 0],
			[5, 8],
		];

		expect(MapContours.simplifyClosed(triangle, 5)).toBe(triangle);
	});
});

function rectangles(
	boxes: Array<{ left: number; top: number; right: number; bottom: number }>,
) {
	const field = new Float32Array(WIDTH * HEIGHT);
	for (const box of boxes) {
		for (let y = box.top; y < box.bottom; y++) {
			for (let x = box.left; x < box.right; x++) field[y * WIDTH + x] = 1;
		}
	}
	return field;
}

/** The box of the pixels a line goes around, the line running through the pixels' edges. */
function boundsOf(points: Point[]) {
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	return {
		left: Math.round(Math.min(...xs)),
		top: Math.round(Math.min(...ys)),
		right: Math.round(Math.max(...xs)),
		bottom: Math.round(Math.max(...ys)),
	};
}
