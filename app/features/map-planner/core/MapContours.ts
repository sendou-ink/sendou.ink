/**
 * Outlines of shapes given as pixels: the closed lines around a shape (marching squares),
 * and their simplification to as few points as a tolerance allows. What turns a map's
 * cutout into the outline its file stores, and a detected Splat Zone into its area.
 */

import type { Point } from "./PlanDocument";

/** Loops shorter than this many points are specks, not part of an outline. */
const MIN_LOOP_POINTS = 24;

/**
 * The closed lines where `field` crosses `level`, longest first, leaving out specks shorter than
 * {@link MIN_LOOP_POINTS} (marching squares between pixel centres, outside the image counting
 * as 0), with sub-pixel corners in the image's coordinates.
 */
export function isoContours(
	field: Float32Array,
	width: number,
	height: number,
	level: number,
): Point[][] {
	const valueAt = (x: number, y: number) =>
		x < 0 || y < 0 || x >= width || y >= height ? 0 : field[y * width + x];
	// grid edges between pixel centres: horizontal ones from (x, y) to (x + 1, y), vertical ones
	// from (x, y) to (x, y + 1), for x and y from -1 to the size, so the padding is included
	const columns = width + 2;
	const rows = height + 2;
	const horizontalId = (x: number, y: number) => (y + 1) * columns + (x + 1);
	const verticalId = (x: number, y: number) =>
		columns * rows + (y + 1) * columns + (x + 1);
	const crossing = new Map<number, Point>();
	const links = new Map<number, number[]>();
	const link = (a: number, b: number) => {
		for (const [from, to] of [
			[a, b],
			[b, a],
		]) {
			const list = links.get(from);
			if (list) {
				list.push(to);
			} else {
				links.set(from, [to]);
			}
		}
	};
	const pointOn = (
		id: number,
		[ax, ay]: Point,
		[bx, by]: Point,
		va: number,
		vb: number,
	) => {
		if (!crossing.has(id)) {
			const t = (level - va) / (vb - va);
			crossing.set(id, [ax + (bx - ax) * t + 0.5, ay + (by - ay) * t + 0.5]);
		}
		return id;
	};

	for (let y = -1; y < height; y++) {
		for (let x = -1; x < width; x++) {
			const topLeft = valueAt(x, y);
			const topRight = valueAt(x + 1, y);
			const bottomRight = valueAt(x + 1, y + 1);
			const bottomLeft = valueAt(x, y + 1);
			const index =
				(topLeft >= level ? 8 : 0) |
				(topRight >= level ? 4 : 0) |
				(bottomRight >= level ? 2 : 0) |
				(bottomLeft >= level ? 1 : 0);
			if (index === 0 || index === 15) continue;

			const top = () =>
				pointOn(horizontalId(x, y), [x, y], [x + 1, y], topLeft, topRight);
			const bottom = () =>
				pointOn(
					horizontalId(x, y + 1),
					[x, y + 1],
					[x + 1, y + 1],
					bottomLeft,
					bottomRight,
				);
			const left = () =>
				pointOn(verticalId(x, y), [x, y], [x, y + 1], topLeft, bottomLeft);
			const right = () =>
				pointOn(
					verticalId(x + 1, y),
					[x + 1, y],
					[x + 1, y + 1],
					topRight,
					bottomRight,
				);
			const centreIsInside =
				(topLeft + topRight + bottomRight + bottomLeft) / 4 >= level;

			switch (index) {
				case 1:
				case 14:
					link(left(), bottom());
					break;
				case 2:
				case 13:
					link(bottom(), right());
					break;
				case 3:
				case 12:
					link(left(), right());
					break;
				case 4:
				case 11:
					link(top(), right());
					break;
				case 6:
				case 9:
					link(top(), bottom());
					break;
				case 7:
				case 8:
					link(left(), top());
					break;
				case 5:
					if (centreIsInside) {
						link(left(), top());
						link(bottom(), right());
					} else {
						link(left(), bottom());
						link(top(), right());
					}
					break;
				case 10:
					if (centreIsInside) {
						link(left(), bottom());
						link(top(), right());
					} else {
						link(left(), top());
						link(bottom(), right());
					}
					break;
			}
		}
	}

	const visited = new Set<number>();
	const loops: Point[][] = [];
	for (const start of links.keys()) {
		if (visited.has(start)) continue;

		const loop: Point[] = [];
		let previous = -1;
		let current = start;
		while (!visited.has(current)) {
			visited.add(current);
			loop.push(crossing.get(current)!);
			const next = links.get(current)!.find((id) => id !== previous);
			if (next === undefined) break;
			previous = current;
			current = next;
		}
		if (loop.length >= MIN_LOOP_POINTS) loops.push(loop);
	}
	return loops.sort((a, b) => b.length - a.length);
}

/** Ramer–Douglas–Peucker on a closed polygon, split at its two farthest apart points. */
export function simplifyClosed(points: Point[], tolerance: number): Point[] {
	if (points.length <= 4) return points;

	const first = 0;
	let farthest = 0;
	let farthestDistance = -1;
	for (let i = 1; i < points.length; i++) {
		const distance = Math.hypot(
			points[i][0] - points[first][0],
			points[i][1] - points[first][1],
		);
		if (distance > farthestDistance) {
			farthestDistance = distance;
			farthest = i;
		}
	}

	const there = simplifyOpen(points.slice(first, farthest + 1), tolerance);
	const back = simplifyOpen(
		[...points.slice(farthest), points[first]],
		tolerance,
	);
	return [...there.slice(0, -1), ...back.slice(0, -1)];
}

function simplifyOpen(points: Point[], tolerance: number): Point[] {
	if (points.length <= 2) return points;

	const [ax, ay] = points[0];
	const [bx, by] = points[points.length - 1];
	const length = Math.hypot(bx - ax, by - ay);
	let farthest = 0;
	let farthestDistance = 0;
	for (let i = 1; i < points.length - 1; i++) {
		const [px, py] = points[i];
		const distance =
			length === 0
				? Math.hypot(px - ax, py - ay)
				: Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / length;
		if (distance > farthestDistance) {
			farthestDistance = distance;
			farthest = i;
		}
	}

	if (farthestDistance <= tolerance) {
		return [points[0], points[points.length - 1]];
	}

	const left = simplifyOpen(points.slice(0, farthest + 1), tolerance);
	const right = simplifyOpen(points.slice(farthest), tolerance);
	return [...left.slice(0, -1), ...right];
}
