import { describe, expect, test } from "vitest";
import * as MapProjection from "./MapProjection";

const projection: MapProjection.Projection = {
	scale: 7.4,
	yaw: 300,
	tilt: 25,
	origin: [938, 581],
};

describe("MapProjection.toRender", () => {
	test("draws the world's origin at the projection's", () => {
		expect(MapProjection.toRender(projection, [0, 0, 0])).toEqual([938, 581]);
	});

	test("draws what is higher further up", () => {
		const [, low] = MapProjection.toRender(projection, [10, 0, 20]);
		const [, high] = MapProjection.toRender(projection, [10, 5, 20]);

		expect(high).toBeLessThan(low);
	});

	test("keeps distances on the ground along the render's x", () => {
		const untilted = { ...projection, yaw: 0 };
		const [fromX] = MapProjection.toRender(untilted, [0, 0, 0]);
		const [toX] = MapProjection.toRender(untilted, [10, 0, 0]);

		expect(toX - fromX).toBeCloseTo(74);
	});
});

describe("MapProjection.toWorld", () => {
	test.each([
		{ why: "on the ground", world: [12.5, 0, -30] },
		{ why: "up high", world: [-4, 13.5, 77.25] },
	] as const)("undoes toRender $why", ({ world }) => {
		const point = MapProjection.toRender(projection, [...world]);
		const back = MapProjection.toWorld(projection, point, world[1]);

		for (const axis of [0, 1, 2]) expect(back[axis]).toBeCloseTo(world[axis]);
	});
});

describe("MapProjection.depthOf", () => {
	test("is more for what hides what is drawn on the same spot", () => {
		const floor: MapProjection.WorldPoint = [3, 0, 8];
		const [x, y] = MapProjection.toRender(projection, floor);
		const above = MapProjection.toWorld(projection, [x, y], 6);

		expect(MapProjection.depthOf(projection, above)).toBeGreaterThan(
			MapProjection.depthOf(projection, floor),
		);
	});
});
