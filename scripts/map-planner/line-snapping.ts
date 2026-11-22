// Moves the straight runs of an outline onto the render's real edges: the map
// is built of boxes, so its border is long straight lines, and the right line
// for a run is the one with backdrop all along its outside and map all along
// its inside. Judged over the whole run, a faint but straight edge (a wall's
// grey side face against a grey backdrop) wins over pixel noise and over
// rivets and stripes, which a pixel by pixel decision follows.

type Point = [x: number, y: number];

/** Runs shorter than this keep their place, too short to judge a line by. */
const MIN_RUN_LENGTH = 8;
/** Furthest a run is moved sideways, in pixels. */
const MAX_OFFSET = 3;
const OFFSET_STEP = 0.25;
/** Most a run is turned, in radians. */
const MAX_TURN = (3 * Math.PI) / 180;
const TURN_STEP = (0.75 * Math.PI) / 180;
/** How far either side of a candidate line its pixels are read. */
const SIDE_DISTANCE = 1.25;
/** How far either side of a candidate line the step across it is read, which pins the line onto the edge. */
const STEP_DISTANCE = 0.5;
/** Weight of the step across the line against the likeness of its sides. */
const STEP_WEIGHT = 1;
/** Unlikeness to the backdrop counts up to this on the map side, so a strong inner edge doesn't win. */
const INSIDE_CAP = 40;
/** How much unlikeness to the backdrop on the outside costs against likeness on the inside. */
const OUTSIDE_WEIGHT = 3;
/** Cost per pixel moved, so an unclear run stays where it is. */
const OFFSET_COST = 1;
/** Score under which no line is clear enough and the run stays. */
const MIN_SCORE = 6;
/** Runs turning less than this from the next one meet halfway instead of at their crossing. */
const MIN_CORNER_TURN = (20 * Math.PI) / 180;
/** Furthest a corner may move to where its runs' lines cross. */
const MAX_CORNER_SHIFT = 4;

/**
 * The polygon with each straight run moved onto the best line near it, see the top of this file.
 * `backdropDistance` is how far a render point's colour is from the backdrop's there, and
 * `isInside` whether a render point is inside the map's shape.
 */
export function snapToEdges(
	polygon: Point[],
	{
		backdropDistance,
		isInside,
	}: {
		backdropDistance: (point: Point) => number;
		isInside: (point: Point) => boolean;
	},
): Point[] {
	const count = polygon.length;
	if (count < 3) return polygon;

	const lines = polygon.map((start, index) =>
		fittedLine(start, polygon[(index + 1) % count], backdropDistance, isInside),
	);

	return polygon.map((vertex, index) => {
		const before = lines[(index - 1 + count) % count];
		const after = lines[index];
		if (!before && !after) return vertex;
		if (!before) return project(vertex, after!);
		if (!after) return project(vertex, before);

		const turn = Math.abs(
			Math.asin(
				Math.max(-1, Math.min(1, cross(before.direction, after.direction))),
			),
		);
		if (turn >= MIN_CORNER_TURN) {
			const corner = crossing(before, after);
			if (corner && distance(corner, vertex) <= MAX_CORNER_SHIFT) return corner;
		}
		const [ax, ay] = project(vertex, before);
		const [bx, by] = project(vertex, after);
		return [(ax + bx) / 2, (ay + by) / 2];
	});
}

interface Line {
	point: Point;
	direction: Point;
}

/** The best line for the run from `start` to `end`, `null` when the run stays. */
function fittedLine(
	start: Point,
	end: Point,
	backdropDistance: (point: Point) => number,
	isInside: (point: Point) => boolean,
): Line | null {
	const length = distance(start, end);
	if (length < MIN_RUN_LENGTH) return null;

	const direction: Point = [
		(end[0] - start[0]) / length,
		(end[1] - start[1]) / length,
	];
	const middle: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
	let outward: Point = [direction[1], -direction[0]];
	if (isInside(add(middle, scale(outward, 3)))) outward = scale(outward, -1);

	let best: { score: number; line: Line } | null = null;
	for (let turn = -MAX_TURN; turn <= MAX_TURN + 1e-9; turn += TURN_STEP) {
		const turned = rotate(direction, turn);
		let turnedOutward = rotate(outward, turn);
		if (dot(turnedOutward, outward) < 0)
			turnedOutward = scale(turnedOutward, -1);

		for (
			let offset = -MAX_OFFSET;
			offset <= MAX_OFFSET + 1e-9;
			offset += OFFSET_STEP
		) {
			const point = add(middle, scale(outward, offset));
			let inside = 0;
			let outside = 0;
			let step = 0;
			let samples = 0;
			for (let along = -length / 2 + 2; along <= length / 2 - 2; along += 1) {
				const onLine = add(point, scale(turned, along));
				inside += Math.min(
					backdropDistance(add(onLine, scale(turnedOutward, -SIDE_DISTANCE))),
					INSIDE_CAP,
				);
				outside += backdropDistance(
					add(onLine, scale(turnedOutward, SIDE_DISTANCE)),
				);
				step += Math.max(
					backdropDistance(add(onLine, scale(turnedOutward, -STEP_DISTANCE))) -
						backdropDistance(add(onLine, scale(turnedOutward, STEP_DISTANCE))),
					0,
				);
				samples++;
			}
			if (samples === 0) continue;

			const score =
				(inside - OUTSIDE_WEIGHT * outside + STEP_WEIGHT * step) / samples -
				OFFSET_COST * Math.abs(offset);
			if (!best || score > best.score) {
				best = { score, line: { point, direction: turned } };
			}
		}
	}

	return best && best.score >= MIN_SCORE ? best.line : null;
}

function project(point: Point, line: Line): Point {
	const along = dot(subtract(point, line.point), line.direction);
	return add(line.point, scale(line.direction, along));
}

function crossing(a: Line, b: Line): Point | null {
	const denominator = cross(a.direction, b.direction);
	if (Math.abs(denominator) < 1e-9) return null;

	const t = cross(subtract(b.point, a.point), b.direction) / denominator;
	return add(a.point, scale(a.direction, t));
}

function rotate([x, y]: Point, angle: number): Point {
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return [x * cos - y * sin, x * sin + y * cos];
}

function add([ax, ay]: Point, [bx, by]: Point): Point {
	return [ax + bx, ay + by];
}

function subtract([ax, ay]: Point, [bx, by]: Point): Point {
	return [ax - bx, ay - by];
}

function scale([x, y]: Point, factor: number): Point {
	return [x * factor, y * factor];
}

function dot([ax, ay]: Point, [bx, by]: Point) {
	return ax * bx + ay * by;
}

function cross([ax, ay]: Point, [bx, by]: Point) {
	return ax * by - ay * bx;
}

function distance(a: Point, b: Point) {
	return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
