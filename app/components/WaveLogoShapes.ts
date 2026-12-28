/**
 * The few different shapes the lines of a wave logo have. Every other line is the same wave further down, so a
 * document that draws each shape once and places it for each line is several kB smaller, on every page.
 */

import type { WaveLogoGeometry } from "./wave-logo-types";

/** Coordinates are rounded to two decimals, so those of the same wave can be this much apart. */
const ROUNDING_TOLERANCE = 0.011;

type Segment = WaveLogoGeometry["segments"][number];

interface SharedShapes {
	/** The path of each shape, where its first line is. */
	shapes: string[];
	/** The lines in the geometry's order: `shapeIndex` of `shapes` moved down by `y`. */
	lines: Array<{ segment: Segment; shapeIndex: number; y: number }>;
}

const cache = new WeakMap<Segment[], SharedShapes>();

/** Worked out once per geometry, as the server draws the logo for every document. */
export function ofSegments(segments: Segment[]) {
	const cached = cache.get(segments);
	if (cached) return cached;

	const found: Array<{ d: string; coordinates: number[] }> = [];
	const lines = segments.map((segment) => {
		const coordinates = coordinatesOf(segment.d);

		for (const [shapeIndex, shape] of found.entries()) {
			const y = distanceDown(shape.coordinates, coordinates);
			if (y !== null) return { segment, shapeIndex, y };
		}

		found.push({ d: segment.d, coordinates });
		return { segment, shapeIndex: found.length - 1, y: 0 };
	});

	const result = { shapes: found.map((shape) => shape.d), lines };
	cache.set(segments, result);

	return result;
}

/** How far below `from` the same wave `to` is, `null` when it is another shape. */
function distanceDown(from: number[], to: number[]) {
	if (from.length !== to.length || from.length < 2) return null;

	const y = Number((to[1] - from[1]).toFixed(2));
	const isSameShape = from.every((coordinate, index) => {
		const expected = index % 2 === 0 ? coordinate : coordinate + y;
		return Math.abs(to[index] - expected) <= ROUNDING_TOLERANCE;
	});

	return isSameShape ? y : null;
}

// x and y in turns: the paths are an "M" followed by cubic curves, all absolute
function coordinatesOf(d: string) {
	return d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
}
