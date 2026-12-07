/**
 * Arrows bent into a curve and attached to pieces. An arrow is drawn along a
 * quadratic curve between its ends whose middle is `bend` away from the
 * straight line's middle. An end attached to a player's token or a marker is
 * where that piece is now, so the arrow follows the piece however it moves,
 * and the curve is cut where it leaves the piece so the arrow ends at its
 * edge. Framework-free, map coordinates.
 */
import {
	type ArrowDrawing,
	MARKER_RADIUS,
	type PieceRef,
	type PlanDocument,
	type Point,
	type SlotIndex,
	TOKEN_RADIUS,
} from "./PlanDocument";

/** How far from a piece's middle a press still lands on it. */
const PIECE_RADII = { player: TOKEN_RADIUS, marker: MARKER_RADIUS } as const;
/** Space left between a piece's edge and the end of an arrow attached to it. */
const ATTACHED_END_GAP = 6;
/** Segments of the polyline a bent arrow is drawn as. */
const CURVE_SEGMENTS = 32;

/** One of an arrow's ends. */
export type ArrowEnd = "from" | "to";

/**
 * The polyline an arrow is drawn along, from its tail to its tip: straight or curved by its
 * bend, an attached end cut back to the edge of its piece. Ends attached to pieces that
 * overlap aren't cut.
 */
export function pathOf(document: PlanDocument, arrow: ArrowDrawing): Point[] {
	const ends = endsOf(document, arrow);
	const curve = arrow.bend
		? sampledCurve(ends.from, middleOf(document, arrow), ends.to)
		: [ends.from, ends.to];

	const fromCut = arrow.fromPiece && pieceOnMap(document, arrow.fromPiece);
	const toCut = arrow.toPiece && pieceOnMap(document, arrow.toPiece);
	const cut = cutAtEnds(curve, {
		from: fromCut ? cutRadius(arrow.fromPiece!) : 0,
		to: toCut ? cutRadius(arrow.toPiece!) : 0,
	});

	return cut ?? curve;
}

/** The middle of an arrow's curve, where it is grabbed to bend it. */
export function middleOf(document: PlanDocument, arrow: ArrowDrawing): Point {
	const { from, to } = endsOf(document, arrow);
	const [normalX, normalY] = normalOf(from, to);
	const bend = arrow.bend ?? 0;

	return [
		(from[0] + to[0]) / 2 + normalX * bend,
		(from[1] + to[1]) / 2 + normalY * bend,
	];
}

/** The bend that puts an arrow's middle as near `point` as it gets: its distance from the line between the ends, signed by side. */
export function bendTowards(
	document: PlanDocument,
	arrow: ArrowDrawing,
	[x, y]: Point,
) {
	const { from, to } = endsOf(document, arrow);
	const [normalX, normalY] = normalOf(from, to);

	return (
		(x - (from[0] + to[0]) / 2) * normalX +
		(y - (from[1] + to[1]) / 2) * normalY
	);
}

/**
 * The topmost piece on the map whose token or marker covers `point`, `null` for none. Tokens
 * are drawn over markers and the last marker over the others.
 */
export function pieceAt(
	document: PlanDocument,
	[x, y]: Point,
): PieceRef | null {
	const isNear = (position: Point, radius: number) =>
		Math.hypot(position[0] - x, position[1] - y) <= radius;

	for (const [slot, player] of document.slots.entries()) {
		if (!player?.position || player.hidden) continue;
		if (isNear(player.position, PIECE_RADII.player)) {
			return { type: "player", slot: slot as SlotIndex };
		}
	}
	for (const marker of document.markers.toReversed()) {
		if (isNear(marker.position, PIECE_RADII.marker)) {
			return { type: "marker", id: marker.id };
		}
	}
	return null;
}

/** Where a piece is on the map, `null` when it isn't on it (an empty slot, a hidden or unplaced token, a removed marker). */
export function pieceOnMap(
	document: PlanDocument,
	piece: PieceRef,
): Point | null {
	if (piece.type === "player") {
		const player = document.slots[piece.slot];
		return player?.position && !player.hidden ? player.position : null;
	}

	return (
		document.markers.find((marker) => marker.id === piece.id)?.position ?? null
	);
}

/** Whether two references are to the same piece. */
export function isSamePiece(a: PieceRef | undefined, b: PieceRef | undefined) {
	if (!a || !b) return false;
	if (a.type === "player" && b.type === "player") return a.slot === b.slot;
	if (a.type === "marker" && b.type === "marker") return a.id === b.id;
	return false;
}

/** Whether any end of an arrow of the drawings is attached to a piece, i.e. their look depends on where the pieces are. */
export function hasAttachedEnds(document: PlanDocument) {
	return document.drawings.some(
		(drawing) =>
			drawing.type === "arrow" && (drawing.fromPiece || drawing.toPiece),
	);
}

/** Where an arrow's ends are: at the middle of the piece an end is attached to, otherwise where it was put. */
function endsOf(
	document: PlanDocument,
	arrow: ArrowDrawing,
): { from: Point; to: Point } {
	return {
		from:
			(arrow.fromPiece && pieceOnMap(document, arrow.fromPiece)) ?? arrow.from,
		to: (arrow.toPiece && pieceOnMap(document, arrow.toPiece)) ?? arrow.to,
	};
}

function cutRadius(piece: PieceRef) {
	return PIECE_RADII[piece.type] + ATTACHED_END_GAP;
}

/** Unit vector at a right angle to the line from `from` to `to`, to the right of its way. */
function normalOf(from: Point, to: Point): Point {
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const length = Math.hypot(dx, dy);
	if (length === 0) return [0, 0];

	return [-dy / length, dx / length];
}

/** The quadratic curve from `from` to `to` passing through `middle` halfway, as a polyline. */
function sampledCurve(from: Point, middle: Point, to: Point): Point[] {
	const control: Point = [
		2 * middle[0] - (from[0] + to[0]) / 2,
		2 * middle[1] - (from[1] + to[1]) / 2,
	];

	return Array.from({ length: CURVE_SEGMENTS + 1 }, (_, index) => {
		const t = index / CURVE_SEGMENTS;
		const a = (1 - t) ** 2;
		const b = 2 * (1 - t) * t;
		const c = t ** 2;
		return [
			a * from[0] + b * control[0] + c * to[0],
			a * from[1] + b * control[1] + c * to[1],
		];
	});
}

/**
 * The polyline without what is within `from` of its first point and within `to` of its last,
 * cut exactly where it crosses those circles. `null` when nothing would be left.
 */
function cutAtEnds(
	points: Point[],
	radii: { from: number; to: number },
): Point[] | null {
	let result = points;
	if (radii.from > 0) {
		const cut = cutStart(result, radii.from);
		if (!cut) return null;
		result = cut;
	}
	if (radii.to > 0) {
		const cut = cutStart(result.toReversed(), radii.to);
		if (!cut) return null;
		result = cut.toReversed();
	}
	return result;
}

/** The polyline from where it first leaves the circle of `radius` around its first point. */
function cutStart(points: Point[], radius: number): Point[] | null {
	const [centerX, centerY] = points[0];
	const distance = ([x, y]: Point) => Math.hypot(x - centerX, y - centerY);

	for (let index = 1; index < points.length; index++) {
		const outside = points[index];
		if (distance(outside) <= radius) continue;

		const inside = points[index - 1];
		const t = crossingOf(inside, outside, points[0], radius);
		const crossing: Point = [
			inside[0] + (outside[0] - inside[0]) * t,
			inside[1] + (outside[1] - inside[1]) * t,
		];
		return [crossing, ...points.slice(index)];
	}
	return null;
}

/** How far along the segment from `inside` to `outside` it crosses the circle, `0–1`. */
function crossingOf(
	inside: Point,
	outside: Point,
	center: Point,
	radius: number,
) {
	const dx = outside[0] - inside[0];
	const dy = outside[1] - inside[1];
	const fx = inside[0] - center[0];
	const fy = inside[1] - center[1];
	const a = dx * dx + dy * dy;
	const b = 2 * (fx * dx + fy * dy);
	const c = fx * fx + fy * fy - radius * radius;
	const root = Math.sqrt(Math.max(0, b * b - 4 * a * c));

	return Math.min(Math.max((-b + root) / (2 * a), 0), 1);
}
