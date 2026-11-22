import { describe, expect, test } from "vitest";
import { detectOutline, type RawImage } from "./outline-detection";

const WIDTH = 320;
const HEIGHT = 180;
/** The map: a grey floor inside white walls, which the detection learns the map's colours from. */
const MAP = { left: 80, top: 50, right: 240, bottom: 130 };
const WALL = 8;
/** A gap in the floor the backdrop shows through, with a wall around it. */
const GAP = { left: 140, top: 75, right: 180, bottom: 105 };
/** A sharp white disc in the backdrop, touching the map's top wall. */
const DISC = { x: 160, y: 32, radius: 20 };
/** Each test runs the whole detection, slow when the other test files run alongside. */
const DETECTION_TIMEOUT_MS = 30_000;

describe("detectOutline", () => {
	test(
		"outlines a sharp map drawn over a blurred, colourful backdrop",
		() => {
			const outline = detectOutline(render());

			expect(outline).toHaveLength(1);
			expectWithinAPixelAndAHalf(boundsOf(outline[0]), MAP);
		},
		DETECTION_TIMEOUT_MS,
	);

	test(
		"takes in something sharp touching the map, unless bound to another render's map",
		() => {
			const withDisc = render({ disc: true });
			const bound = new Uint8Array(WIDTH * HEIGHT);
			for (let y = MAP.top; y < MAP.bottom; y++) {
				for (let x = MAP.left; x < MAP.right; x++) bound[y * WIDTH + x] = 1;
			}

			expect(boundsOf(detectOutline(withDisc)[0]).top).toBeLessThan(
				DISC.y - DISC.radius + 2,
			);
			// a bound lets the outline past it by a few pixels, for renders not lining up exactly
			expect(
				boundsOf(detectOutline(withDisc, { bound })[0]).top,
			).toBeGreaterThanOrEqual(MAP.top - 6);
		},
		DETECTION_TIMEOUT_MS,
	);

	test(
		"cuts a gap the backdrop shows through as a hole, from a point in it",
		() => {
			const withGap = render({ gap: true });

			expect(detectOutline(withGap)).toHaveLength(1);

			const [outer, hole] = detectOutline(withGap, { holes: [[160, 90]] });
			expectWithinAPixelAndAHalf(boundsOf(outer), MAP);
			expectWithinAPixelAndAHalf(boundsOf(hole), GAP);
		},
		DETECTION_TIMEOUT_MS,
	);
});

function render({ disc = false, gap = false } = {}): RawImage {
	const data = new Uint8Array(WIDTH * HEIGHT * 3);
	for (let y = 0; y < HEIGHT; y++) {
		for (let x = 0; x < WIDTH; x++) {
			const o = (y * WIDTH + x) * 3;
			const pixel = pixelAt(x, y, { disc, gap });
			data[o] = pixel[0];
			data[o + 1] = pixel[1];
			data[o + 2] = pixel[2];
		}
	}
	return { width: WIDTH, height: HEIGHT, channels: 3, data };
}

function pixelAt(
	x: number,
	y: number,
	{ disc, gap }: { disc: boolean; gap: boolean },
): [number, number, number] {
	const inGap =
		gap && x >= GAP.left && x < GAP.right && y >= GAP.top && y < GAP.bottom;
	const inGapWall =
		gap &&
		!inGap &&
		x >= GAP.left - 4 &&
		x < GAP.right + 4 &&
		y >= GAP.top - 4 &&
		y < GAP.bottom + 4;
	if (inGapWall) return [232, 232, 230];
	const inMap =
		!inGap && x >= MAP.left && x < MAP.right && y >= MAP.top && y < MAP.bottom;
	if (inMap) {
		const inFloor =
			x >= MAP.left + WALL &&
			x < MAP.right - WALL &&
			y >= MAP.top + WALL &&
			y < MAP.bottom - WALL;
		// a wall across the floor too, as maps have walls inside as well as around them
		const inInnerWall = x >= 200 && x < 206;
		return inFloor && !inInnerWall ? [90, 90, 92] : [232, 232, 230];
	}
	if (disc && Math.hypot(x - DISC.x, y - DISC.y) <= DISC.radius) {
		return [245, 240, 225];
	}

	// a smooth gradient, as blurred as the renders' backdrops
	return [
		Math.round(200 - x / 4),
		Math.round(110 + y / 3),
		Math.round(60 + x / 8),
	];
}

function boundsOf(polygon: Array<[number, number]>) {
	const xs = polygon.map(([x]) => x);
	const ys = polygon.map(([, y]) => y);

	return {
		left: Math.min(...xs),
		top: Math.min(...ys),
		right: Math.max(...xs),
		bottom: Math.max(...ys),
	};
}

function expectWithinAPixelAndAHalf(
	actual: ReturnType<typeof boundsOf>,
	expected: typeof MAP,
) {
	for (const side of ["left", "top", "right", "bottom"] as const) {
		expect(
			Math.abs(actual[side] - expected[side]),
			`${side}: ${actual[side]}`,
		).toBeLessThanOrEqual(1.5);
	}
}
