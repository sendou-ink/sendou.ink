import { describe, expect, test } from "vitest";
import * as MapCutout from "./MapCutout";

const WIDTH = 240;
const HEIGHT = 160;
/** The map: a grey floor inside white walls. */
const MAP = { left: 60, top: 40, right: 180, bottom: 120 };
const WALL = 8;
/** A gap in the floor the backdrop's orange shows through, walled off like the map's rim. */
const GAP = { left: 90, top: 55, right: 150, bottom: 105 };
const GAP_COLOUR = [240, 160, 60];
/** A room of the map, walled off from the rest of the floor. */
const ROOM = { left: 60, top: 40, right: 100, bottom: 80 };

describe("MapCutout.cut", () => {
	test("keeps the sharp map and drops the blurred backdrop around it", () => {
		const { mask, box } = cutOf(render());

		expect(isMapAt(mask, 120, 50)).toBe(true);
		expect(isMapAt(mask, MAP.left + 2, 80)).toBe(true);
		expect(isMapAt(mask, 20, 20)).toBe(false);
		expect(isMapAt(mask, 220, 140)).toBe(false);
		expectWithin(box!.x, MAP.left, 2);
		expectWithin(box!.y, MAP.top, 2);
		expectWithin(box!.x + box!.width, MAP.right, 2);
		expectWithin(box!.y + box!.height, MAP.bottom, 2);
	});

	test("makes the backdrop transparent and leaves the map's pixels as they are", () => {
		const image = render();
		const { pixels } = cutOf(image);

		expect(alphaAt(pixels, 20, 20)).toBe(0);
		expect(alphaAt(pixels, 150, 100)).toBe(255);
		expect(colourAt(pixels, 150, 100)).toEqual(colourAt(image, 150, 100));
	});

	test("cuts out a gap the bright backdrop shows through, unless told not to", () => {
		const image = render({ withGap: true });

		expect(isMapAt(cutOf(image).mask, 120, 80)).toBe(false);
		expect(isMapAt(cutOf(image, { removeGaps: false }).mask, 120, 80)).toBe(
			true,
		);
	});

	test("a fix cuts a region out, and a later one of the same region brings it back", () => {
		const image = render({ withRoom: true });
		const inRoom: [number, number] = [80, 60];

		expect(isMapAt(cutOf(image).mask, ...inRoom)).toBe(true);
		expect(
			isMapAt(cutOf(image, { fixes: [[...inRoom, 0]] }).mask, ...inRoom),
		).toBe(false);
		expect(
			isMapAt(
				cutOf(image, {
					fixes: [
						[...inRoom, 0],
						[inRoom[0] + 3, inRoom[1] + 3, 1],
					],
				}).mask,
				...inRoom,
			),
		).toBe(true);
	});

	test("a fix away from the room leaves the room alone", () => {
		const image = render({ withRoom: true });

		expect(isMapAt(cutOf(image, { fixes: [[150, 100, 0]] }).mask, 80, 60)).toBe(
			true,
		);
	});

	test("shrink takes pixels off the rim", () => {
		const image = render();
		const count = (mask: Uint8Array) =>
			mask.reduce((sum, value) => sum + value, 0);

		expect(count(cutOf(image, { shrink: 3 }).mask)).toBeLessThan(
			count(cutOf(image, { shrink: 0 }).mask),
		);
	});

	test("leaves nothing of a render without a hard edge", () => {
		expect(cutOf(render({ withMap: false })).box).toBeNull();
	});
});

describe("MapCutout.regionAt", () => {
	test("is the same region for two points of one floor, another across a wall", () => {
		const image = render({ withRoom: true });
		const segmentation = MapCutout.segment(
			image,
			WIDTH,
			HEIGHT,
			MapCutout.DEFAULT_SETTINGS,
		);
		const at = (x: number, y: number) =>
			MapCutout.regionAt(segmentation, WIDTH, HEIGHT, x, y)?.region;

		expect(at(150, 100)).toBe(at(160, 60));
		expect(at(80, 60)).not.toBe(at(150, 100));
		expect(at(-1, 5)).toBeUndefined();
	});
});

describe("MapCutout.storedOf", () => {
	test("is nothing for the defaults", () => {
		expect(MapCutout.storedOf(MapCutout.DEFAULT_SETTINGS)).toBeUndefined();
	});

	test("keeps only what differs, which settingsOf puts back", () => {
		const settings: MapCutout.Settings = {
			...MapCutout.DEFAULT_SETTINGS,
			edgeThreshold: 26,
			fixes: [[10, 20, 1]],
		};
		const stored = MapCutout.storedOf(settings);

		expect(stored).toEqual({ edgeThreshold: 26, fixes: [[10, 20, 1]] });
		expect(MapCutout.settingsOf(stored)).toEqual(settings);
	});
});

function cutOf(
	image: Uint8ClampedArray,
	settings: Partial<MapCutout.Settings> = {},
) {
	return MapCutout.cut(image, WIDTH, HEIGHT, {
		...MapCutout.DEFAULT_SETTINGS,
		...settings,
	});
}

/** A render: a smooth orange to blue backdrop with the map drawn sharp over it. */
function render({
	withMap = true,
	withGap = false,
	withRoom = false,
}: {
	withMap?: boolean;
	withGap?: boolean;
	withRoom?: boolean;
} = {}) {
	const image = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
	const backdropAt = (x: number) => {
		const share = x / WIDTH;
		return [
			230 - 150 * share,
			150 + 30 * share,
			60 + 180 * share,
		] satisfies number[];
	};
	const isIn = (
		box: { left: number; top: number; right: number; bottom: number },
		x: number,
		y: number,
		inset = 0,
	) =>
		x >= box.left + inset &&
		x < box.right - inset &&
		y >= box.top + inset &&
		y < box.bottom - inset;

	for (let y = 0; y < HEIGHT; y++) {
		for (let x = 0; x < WIDTH; x++) {
			let colour: number[] = backdropAt(x);
			if (withMap && isIn(MAP, x, y)) {
				colour = isIn(MAP, x, y, WALL) ? [110, 110, 112] : [245, 245, 245];
				if (withRoom && isIn(ROOM, x, y) && !isIn(ROOM, x, y, WALL)) {
					colour = [245, 245, 245];
				}
				if (withGap && isIn(GAP, x, y)) {
					colour = isIn(GAP, x, y, WALL) ? GAP_COLOUR : [245, 245, 245];
				}
			}
			image.set([...colour, 255], (y * WIDTH + x) * 4);
		}
	}
	return image;
}

function isMapAt(mask: Uint8Array, x: number, y: number) {
	return mask[y * WIDTH + x] === 1;
}

function alphaAt(pixels: Uint8ClampedArray, x: number, y: number) {
	return pixels[(y * WIDTH + x) * 4 + 3];
}

function colourAt(pixels: Uint8ClampedArray, x: number, y: number) {
	const offset = (y * WIDTH + x) * 4;
	return [...pixels.slice(offset, offset + 3)];
}

function expectWithin(actual: number, expected: number, tolerance: number) {
	expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}
