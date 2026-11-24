// Finds the Splat Zones of a map in its SZ MINI render. The render shows each
// zone as a dotted hatching in one colour (purple on most maps) on the floor,
// broken up where walls, grates and the anchor icon stand over it. The
// hatching is found by its colour, the spawn rings (the same hue on some maps)
// are left out by where they are, nearby pieces are grouped into zones and
// each zone's pieces are closed over what stands on them and traced.

import {
	isoContours,
	simplifyClosed,
} from "../../app/features/map-planner/core/MapContours";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import {
	boxBlur,
	fillEnclosed,
	morph,
	patches,
	type RawImage,
} from "./image-ops";

/** Hue of the zone hatching on most maps, in degrees. */
const DEFAULT_ZONE_HUE = 306;

const PARAMS = {
	/** Colours are judged on the render blurred this much, the hatching's dots and gaps averaged. */
	blurRadius: 2,
	/** A pixel this colourful (max − min of RGB) or more can be hatching. */
	minChroma: 30,
	/** How far from the zone hue the hatching's hue may be, in degrees. */
	hueTolerance: 20,
	/** Bridges the gaps between the hatching's dots. */
	dotRadius: 3,
	/** Pieces of hatching smaller than this, in pixels, are specks. */
	minPieceArea: 150,
	/** Yellow (team A's) spawn ring hues, in degrees. */
	spawnHue: [40, 70],
	/** Hatching this close to a spawn ring's centre is the ring, in render pixels. */
	spawnRadius: 70,
	/** Pieces of hatching this close are one zone, split by something standing on it. */
	groupRadius: 20,
	/** Grows the grouping by this much until there are no more groups than zones. */
	groupRadiusStep: 4,
	/** How far from the render's centre the centre of symmetry is searched, in render pixels. */
	symmetrySearch: 40,
	/** Step of the coarse search for the centre of symmetry, in half render pixels. */
	symmetryStep: 4,
	/** The hatching is mirrored only when at least this share of it is on its mirror image already, i.e. the map is point symmetric. */
	minSymmetricShare: 0.4,
	/** What stands on a zone (walls, grates, the anchor icon) up to twice this wide is closed over. */
	closeRadius: 24,
	/** How far the traced polygon may stray from the zone's pixels. */
	simplifyTolerance: 2,
};

/** What is known of a map's zones, see {@link detectZones}. */
export interface ZoneHints {
	/** Hue of the hatching in degrees, {@link DEFAULT_ZONE_HUE} if left out. */
	hue?: number;
	/** How many zones the map has, 1 if left out. */
	count?: number;
	/** Whether each zone is the convex hull of its pieces, for zones broken up by something wider than the closing bridges. */
	convex?: boolean;
	/** The centre of symmetry, for hatching too hidden to find it by. */
	centre?: Point;
}

/**
 * The zones in an SZ render, each a polygon in render pixels, from left to right by their
 * centres. `inside` (1 inside) is the map's outline filled. The maps are point symmetric, so
 * the hatching found is added to its own mirror image: what a wall hides on one side shows on
 * the other.
 */
export function detectZones(
	image: RawImage,
	{
		inside,
		hue = DEFAULT_ZONE_HUE,
		count = 1,
		convex = false,
		centre,
	}: ZoneHints & { inside: Uint8Array },
): Point[][] {
	const { width, height } = image;
	const colours = blurredColours(image, PARAMS.blurRadius);

	const hatching = new Uint8Array(width * height);
	const yellow = new Uint8Array(width * height);
	for (let i = 0; i < hatching.length; i++) {
		if (!inside[i]) continue;

		const colour = hueAndChroma(colours, i);
		if (colour.chroma < PARAMS.minChroma) continue;

		if (hueDistance(colour.hue, hue) <= PARAMS.hueTolerance) hatching[i] = 1;
		if (colour.hue >= PARAMS.spawnHue[0] && colour.hue <= PARAMS.spawnHue[1]) {
			yellow[i] = 1;
		}
	}

	const spawns = spawnCentres(yellow, image);
	const pieces = patches(
		closed(hatching, image, PARAMS.dotRadius),
		width,
		height,
	)
		.filter((piece) => piece.length >= PARAMS.minPieceArea)
		.filter((piece) => {
			const [x, y] = centreOf(piece, width);
			return spawns.every(
				([sx, sy]) => Math.hypot(x - sx, y - sy) > PARAMS.spawnRadius,
			);
		});

	const found = new Uint8Array(width * height);
	for (const i of pieces.flat()) found[i] = 1;
	const zonePixels = withMirrorImage(found, image, centre);

	const zones: Point[][] = [];
	for (const group of grouped(zonePixels, image, count)) {
		const mask = new Uint8Array(width * height);
		for (const i of group) mask[i] = zonePixels[i];
		const filled = fillEnclosed(closed(mask, image, PARAMS.closeRadius), image);
		const loops = isoContours(Float32Array.from(filled), width, height, 0.5);
		if (loops.length === 0) continue;

		zones.push(
			loops.length === 1 && !convex
				? simplifyClosed(loops[0], PARAMS.simplifyTolerance)
				: convexHull(loops.flat()),
		);
	}

	return zones.sort((a, b) => centreX(a) - centreX(b));
}

/**
 * The mask together with its mirror image through the centre of symmetry: `centre` when given,
 * otherwise the point near the render's centre that makes the two overlap the most. The mask
 * alone when they overlap too little for the map to be point symmetric.
 */
function withMirrorImage(
	mask: Uint8Array,
	image: RawImage,
	centre: Point | undefined,
) {
	const { width, height } = image;
	const pixels: number[] = [];
	for (let i = 0; i < mask.length; i++) if (mask[i]) pixels.push(i);

	/** Pixels on both the mask and its mirror image through the point (`twiceX` / 2, `twiceY` / 2). */
	const overlap = (twiceX: number, twiceY: number) => {
		let count = 0;
		for (const i of pixels) {
			const x = twiceX - (i % width);
			const y = twiceY - Math.floor(i / width);
			if (x >= 0 && y >= 0 && x < width && y < height && mask[y * width + x]) {
				count++;
			}
		}
		return count;
	};
	const bestAround = (
		[aroundX, aroundY]: Point,
		reach: number,
		step: number,
	): Point => {
		let best: Point = [aroundX, aroundY];
		let bestOverlap = -1;
		for (let dy = -reach; dy <= reach; dy += step) {
			for (let dx = -reach; dx <= reach; dx += step) {
				const candidate = overlap(aroundX + dx, aroundY + dy);
				if (candidate > bestOverlap) {
					bestOverlap = candidate;
					best = [aroundX + dx, aroundY + dy];
				}
			}
		}
		return best;
	};

	const [doubleX, doubleY] = centre
		? [Math.round(centre[0] * 2), Math.round(centre[1] * 2)]
		: bestAround(
				bestAround(
					[width, height],
					PARAMS.symmetrySearch * 2,
					PARAMS.symmetryStep,
				),
				PARAMS.symmetryStep,
				1,
			);
	if (
		!centre &&
		overlap(doubleX, doubleY) < pixels.length * PARAMS.minSymmetricShare
	) {
		return mask;
	}

	const result = Uint8Array.from(mask);
	for (const i of pixels) {
		const x = doubleX - (i % width);
		const y = doubleY - Math.floor(i / width);
		if (x >= 0 && y >= 0 && x < width && y < height) result[y * width + x] = 1;
	}
	return result;
}

/** The mask's 4-connected parts after bringing together parts this close, at most `count` of them. */
function grouped(mask: Uint8Array, image: RawImage, count: number) {
	const { width, height } = image;
	let radius = count > 1 ? PARAMS.groupRadiusStep : PARAMS.groupRadius;
	while (true) {
		const groups = patches(
			morph(mask, width, height, 1, radius),
			width,
			height,
		);
		if (groups.length <= count) return groups;

		radius += PARAMS.groupRadiusStep;
	}
}

function blurredColours(image: RawImage, radius: number) {
	const { width, height, channels, data } = image;
	return [0, 1, 2].map((channel) => {
		const values = new Float32Array(width * height);
		for (let i = 0; i < values.length; i++) {
			values[i] = data[i * channels + channel];
		}
		boxBlur(values, width, height, radius);
		return values;
	});
}

function hueAndChroma([red, green, blue]: Float32Array[], i: number) {
	const r = red[i];
	const g = green[i];
	const b = blue[i];
	const max = Math.max(r, g, b);
	const chroma = max - Math.min(r, g, b);
	if (chroma === 0) return { hue: 0, chroma };

	const sector =
		max === r
			? ((g - b) / chroma + 6) % 6
			: max === g
				? (b - r) / chroma + 2
				: (r - g) / chroma + 4;
	return { hue: sector * 60, chroma };
}

function hueDistance(a: number, b: number) {
	const distance = Math.abs(a - b) % 360;
	return Math.min(distance, 360 - distance);
}

/**
 * Centres of both spawn rings: team A's is the biggest yellow piece, team B's (in a hue that can
 * be the hatching's) across the render's centre from it, the maps being point symmetric.
 */
function spawnCentres(yellow: Uint8Array, image: RawImage): Point[] {
	const { width, height } = image;
	const pieces = patches(
		closed(yellow, image, PARAMS.dotRadius),
		width,
		height,
	);
	if (pieces.length === 0) return [];

	const ring = pieces.reduce((biggest, piece) =>
		piece.length > biggest.length ? piece : biggest,
	);
	const [x, y] = centreOf(ring, width);
	return [
		[x, y],
		[width - x, height - y],
	];
}

function closed(mask: Uint8Array, image: RawImage, radius: number) {
	const { width, height } = image;
	return morph(morph(mask, width, height, 1, radius), width, height, 0, radius);
}

function centreOf(pixels: number[], width: number): Point {
	let x = 0;
	let y = 0;
	for (const i of pixels) {
		x += i % width;
		y += Math.floor(i / width);
	}
	return [x / pixels.length, y / pixels.length];
}

function centreX(polygon: Point[]) {
	return polygon.reduce((sum, [x]) => sum + x, 0) / polygon.length;
}

/** Andrew's monotone chain, counter-clockwise on screen. */
function convexHull(points: Point[]): Point[] {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const cross = (o: Point, a: Point, b: Point) =>
		(a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
	const half = (list: Point[]) => {
		const hull: Point[] = [];
		for (const point of list) {
			while (
				hull.length >= 2 &&
				cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0
			) {
				hull.pop();
			}
			hull.push(point);
		}
		hull.pop();
		return hull;
	};
	return [...half(sorted), ...half([...sorted].reverse())];
}
