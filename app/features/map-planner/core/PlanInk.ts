/**
 * Map control ink: the plan's coarse grid of cells (see {@link INK_GRID}), each neutral or
 * owned by a team, painted with a big round brush and only where the map's outline is.
 * Also turns the grid into smooth outlines, so it is drawn as ink rather than as squares, and
 * gives the grids between two, so a change of the ink is shown crawling over the map.
 * Framework-free.
 */

import * as R from "remeda";
import {
	type DrawingSize,
	INK_CELL_SIZE,
	INK_GRID,
	type InkCell,
	type PlanDocument,
	type Point,
} from "./PlanDocument";
import * as PlanGeometry from "./PlanGeometry";
import type { PlanOperation } from "./PlanOperation";

/** In map coordinates. Ink only a cell or two wide would fade in the blur of {@link outlinesOf}. */
export const BRUSH_RADIUSES: Record<DrawingSize, number> = {
	S: 45,
	M: 70,
	L: 110,
};

/** Rows of the outline checked per row of cells, so slivers of the map count too. */
const MASK_SUBROWS = 4;
/** Samples per cell side of the smoothed field the ink outlines are traced on. */
const SAMPLES_PER_CELL = 4;
const SAMPLE_SIZE = INK_CELL_SIZE / SAMPLES_PER_CELL;
/** How far the cells are blurred into each other, in samples. */
const BLUR_SIGMA = 3;
const BLUR_RADIUS = Math.ceil(BLUR_SIGMA * 3);
/** The neighbours a forward pass of {@link distancesFrom} looks back at: column and row step back, and its length. */
const CHAMFER_STEPS = [
	[1, 0, 1],
	[0, 1, 1],
	[1, 1, Math.SQRT2],
	[-1, 1, Math.SQRT2],
] as const;
/** Cells on each side of a sample's own that the blur reaches. */
const PHASE_REACH = Math.ceil(BLUR_RADIUS / SAMPLES_PER_CELL);
/** Cells of empty field kept around the inked ones, so every outline closes. */
const FIELD_PADDING_CELLS = Math.ceil((BLUR_RADIUS + 1) / SAMPLES_PER_CELL);
/** Blurred coverage where ink begins, under ½ so thin lines don't vanish. */
const INK_THRESHOLD = 0.4;
/** Below this share of map around a point, ink isn't measured against the map there. */
const MIN_MAP_COVERAGE = 0.05;

/** Per cell of {@link INK_GRID}, `1` where it can be painted, i.e. where any of it is on the map. */
export type InkMask = Uint8Array;

/** The cells covering any part of the outline, its polygons drawn even-odd like the map's. */
export function maskOf(outline: Point[][]): InkMask {
	const mask = new Uint8Array(INK_GRID.columns * INK_GRID.rows);

	for (let row = 0; row < INK_GRID.rows; row++) {
		for (let subrow = 0; subrow < MASK_SUBROWS; subrow++) {
			const y = (row + (subrow + 0.5) / MASK_SUBROWS) * INK_CELL_SIZE;
			const crossings = outline
				.flatMap((polygon) => crossingsAt(polygon, y))
				.sort((a, b) => a - b);

			for (let i = 0; i + 1 < crossings.length; i += 2) {
				const first = Math.max(0, Math.floor(crossings[i] / INK_CELL_SIZE));
				const last = Math.min(
					INK_GRID.columns - 1,
					Math.ceil(crossings[i + 1] / INK_CELL_SIZE) - 1,
				);
				for (let column = first; column <= last; column++) {
					mask[row * INK_GRID.columns + column] = 1;
				}
			}
		}
	}

	return mask;
}

/**
 * Paints the cells the brush covers moving from `from` to `to` (the same point for a dab) with
 * `value`, `0` being neutral, i.e. erasing. Only cells of the mask that change are set.
 */
export function paint(
	document: PlanDocument,
	{
		from,
		to,
		value,
		size,
		mask,
	}: {
		from: Point;
		to: Point;
		value: InkCell;
		size: DrawingSize;
		mask: InkMask;
	},
): PlanOperation[] {
	const cells: Array<[number, InkCell]> = [];
	for (const index of cellsAlong(from, to, BRUSH_RADIUSES[size])) {
		if (mask[index] === 1 && document.ink[index] !== value) {
			cells.push([index, value]);
		}
	}

	return cells.length > 0 ? [{ type: "setInk", cells }] : [];
}

/**
 * The share of an area the ink of one value covers: of the cells with their middle inside the
 * polygon, or of the one cell around its middle when it is too small to hold any.
 */
export function shareIn(
	ink: readonly InkCell[],
	polygon: Point[],
	value: InkCell,
) {
	const xs = polygon.map(([x]) => x);
	const ys = polygon.map(([, y]) => y);
	const cellOf = (coordinate: number, cells: number) =>
		Math.min(Math.max(Math.floor(coordinate / INK_CELL_SIZE), 0), cells - 1);
	const [firstColumn, lastColumn] = [Math.min(...xs), Math.max(...xs)].map(
		(x) => cellOf(x, INK_GRID.columns),
	);
	const [firstRow, lastRow] = [Math.min(...ys), Math.max(...ys)].map((y) =>
		cellOf(y, INK_GRID.rows),
	);

	let inside = 0;
	let covered = 0;
	for (let row = firstRow; row <= lastRow; row++) {
		for (let column = firstColumn; column <= lastColumn; column++) {
			const middle: Point = [
				(column + 0.5) * INK_CELL_SIZE,
				(row + 0.5) * INK_CELL_SIZE,
			];
			if (!PlanGeometry.isInPolygon(middle, polygon)) continue;

			inside++;
			if (ink[row * INK_GRID.columns + column] === value) covered++;
		}
	}
	if (inside > 0) return covered / inside;

	const column = cellOf(
		(Math.min(...xs) + Math.max(...xs)) / 2,
		INK_GRID.columns,
	);
	const row = cellOf((Math.min(...ys) + Math.max(...ys)) / 2, INK_GRID.rows);
	return ink[row * INK_GRID.columns + column] === value ? 1 : 0;
}

/**
 * The outlines of each team's ink in map coordinates, team A's first, traced on the cells
 * blurred into each other so that blocks of cells become rounded blobs. Closed polygons to be
 * filled even-odd (holes are polygons inside others); where the two teams' ink meets, both
 * share the same line. Given the mask, cells off the map don't count as neutral, so ink runs
 * up to the walls (and past them, to be clipped to the outline).
 */
export function outlinesOf(
	ink: InkCell[],
	mask: InkMask | null,
): [Point[][], Point[][]] {
	const area = inkedArea(ink);
	if (!area) return [[], []];

	const box: FieldBox = {
		firstColumn: area.column - FIELD_PADDING_CELLS,
		firstRow: area.row - FIELD_PADDING_CELLS,
		columns: area.columns + FIELD_PADDING_CELLS * 2,
		rows: area.rows + FIELD_PADDING_CELLS * 2,
	};
	const { firstColumn, firstRow } = box;
	const width = box.columns * SAMPLES_PER_CELL;
	const height = box.rows * SAMPLES_PER_CELL;

	const mapCoverage = mask ? maskCoverage(mask, box) : null;
	const coverageOfMap = (value: InkCell) => {
		const field = coverage(box, (index) => ink[index] === value);
		if (!mapCoverage) return field;

		for (let i = 0; i < field.length; i++) {
			field[i] =
				mapCoverage[i] < MIN_MAP_COVERAGE
					? field[i]
					: Math.min(1, field[i] / mapCoverage[i]);
		}
		return field;
	};
	const coverages = [coverageOfMap(1), coverageOfMap(2)];

	const outlinesOfTeam = (team: 0 | 1) => {
		const own = coverages[team];
		const other = coverages[1 - team];
		// inked where the team covers enough of the map and more of it than the other team
		const field = new Float32Array(width * height);
		for (let i = 0; i < field.length; i++) {
			field[i] = Math.min(own[i] - INK_THRESHOLD, own[i] - other[i]);
		}

		return traceOutlines(field, width, height).map((polygon) =>
			polygon.map(
				([x, y]): Point => [
					(firstColumn * SAMPLES_PER_CELL + x + 0.5) * SAMPLE_SIZE,
					(firstRow * SAMPLES_PER_CELL + y + 0.5) * SAMPLE_SIZE,
				],
			),
		);
	};

	return [outlinesOfTeam(0), outlinesOfTeam(1)];
}

/**
 * The ink on its way from one grid to another, to show the change instead of jumping to it: the
 * grid `progress` (0–1) into it. Ink crawls forward from where its team already has ink, the
 * nearest cells first, and ink that goes away recedes the same way towards what stays neutral.
 * Ink of a team that had none spreads from the middle of where it will be. Whatever the distances,
 * every colour starts moving at 0 and is in place at 1.
 */
export function crawl(
	from: InkCell[],
	to: InkCell[],
): (progress: number) => InkCell[] {
	const turnsAt = new Float32Array(to.length);
	const turningAt: number[] = [];
	let isChanging = false;

	for (const value of [0, 1, 2] as const) {
		const turning: number[] = [];
		for (const [index, cell] of to.entries()) {
			if (cell === value && from[index] !== value) turning.push(index);
		}
		if (turning.length === 0) continue;
		isChanging = true;

		const hasInkAlready = from.includes(value);
		const middle = middleOf(turning);
		const distances = distancesFrom((index) =>
			hasInkAlready ? from[index] === value : index === middle,
		);
		const farthest = turning.reduce(
			(max, index) => Math.max(max, distances[index]),
			0,
		);
		for (const index of turning) {
			turnsAt[index] = farthest === 0 ? 1 : distances[index] / farthest;
			turningAt.push(turnsAt[index]);
		}
	}
	if (!isChanging) return () => to;

	// the same cells turned give the very same grid, so it isn't traced again
	turningAt.sort((a, b) => a - b);
	let last: { turned: number; ink: InkCell[] } | null = null;
	return (progress) => {
		if (progress >= 1) return to;

		const turned = R.sortedIndex(turningAt, progress);
		if (last?.turned === turned) return last.ink;

		const ink = to.map((cell, index) =>
			cell === from[index] || turnsAt[index] < progress ? cell : from[index],
		);
		last = { turned, ink };
		return ink;
	};
}

/** Indexes of the cells whose centre the brush passes over, swept along the line. */
function cellsAlong(from: Point, to: Point, radius: number): Set<number> {
	const cells = new Set<number>();
	const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
	const steps = Math.max(1, Math.ceil(length / (INK_CELL_SIZE / 2)));

	for (let step = 0; step <= steps; step++) {
		const x = from[0] + ((to[0] - from[0]) * step) / steps;
		const y = from[1] + ((to[1] - from[1]) * step) / steps;
		const reach = Math.ceil(radius / INK_CELL_SIZE);
		const centerColumn = Math.floor(x / INK_CELL_SIZE);
		const centerRow = Math.floor(y / INK_CELL_SIZE);

		for (let row = centerRow - reach; row <= centerRow + reach; row++) {
			if (row < 0 || row >= INK_GRID.rows) continue;
			for (
				let column = centerColumn - reach;
				column <= centerColumn + reach;
				column++
			) {
				if (column < 0 || column >= INK_GRID.columns) continue;
				const cellX = (column + 0.5) * INK_CELL_SIZE;
				const cellY = (row + 0.5) * INK_CELL_SIZE;
				if (Math.hypot(cellX - x, cellY - y) <= radius) {
					cells.add(row * INK_GRID.columns + column);
				}
			}
		}
	}

	return cells;
}

/** X coordinates where the horizontal line at `y` crosses the polygon's edges. */
function crossingsAt(polygon: Point[], y: number) {
	const crossings: number[] = [];
	for (let i = 0; i < polygon.length; i++) {
		const [ax, ay] = polygon[i];
		const [bx, by] = polygon[(i + 1) % polygon.length];
		if (ay <= y !== by <= y) {
			crossings.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
		}
	}
	return crossings;
}

/** The cells box around every inked cell, `null` without ink. */
function inkedArea(ink: InkCell[]) {
	let left = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;

	for (let index = 0; index < ink.length; index++) {
		if (ink[index] === 0) continue;
		const column = index % INK_GRID.columns;
		const row = Math.floor(index / INK_GRID.columns);
		left = Math.min(left, column);
		right = Math.max(right, column);
		top = Math.min(top, row);
		bottom = Math.max(bottom, row);
	}
	if (left > right) return null;

	return {
		column: left,
		row: top,
		columns: right - left + 1,
		rows: bottom - top + 1,
	};
}

/** Cells of the grid, the box's top left one first, sampled {@link SAMPLES_PER_CELL} times per side. */
interface FieldBox {
	firstColumn: number;
	firstRow: number;
	columns: number;
	rows: number;
}

/**
 * The samples of the box blurred, from `1` where the cells `isCovered` holds for are, cells off
 * the grid and beyond the box counting as uncovered. Every sample of a cell starts out alike, so
 * the blur weighs whole cells, by the share of the kernel falling on each (see
 * {@link phaseKernels}), and skips rows without any.
 */
function coverage(box: FieldBox, isCovered: (index: number) => boolean) {
	const width = box.columns * SAMPLES_PER_CELL;
	const kernels = phaseKernels();
	const taps = PHASE_REACH * 2 + 1;

	const rowsBlurred = new Float32Array(box.rows * width);
	const isRowCovered = new Uint8Array(box.rows);
	const cells = new Uint8Array(box.columns);
	for (let boxRow = 0; boxRow < box.rows; boxRow++) {
		const row = box.firstRow + boxRow;
		if (row < 0 || row >= INK_GRID.rows) continue;

		let hasCells = false;
		for (let boxColumn = 0; boxColumn < box.columns; boxColumn++) {
			const column = box.firstColumn + boxColumn;
			const covered =
				column >= 0 &&
				column < INK_GRID.columns &&
				isCovered(row * INK_GRID.columns + column);
			cells[boxColumn] = covered ? 1 : 0;
			hasCells ||= covered;
		}
		if (!hasCells) continue;

		isRowCovered[boxRow] = 1;
		const offset = boxRow * width;
		for (let boxColumn = 0; boxColumn < box.columns; boxColumn++) {
			for (let phase = 0; phase < SAMPLES_PER_CELL; phase++) {
				const kernel = kernels[phase];
				let sum = 0;
				for (let tap = 0; tap < taps; tap++) {
					const source = boxColumn + tap - PHASE_REACH;
					if (source >= 0 && source < box.columns && cells[source] === 1) {
						sum += kernel[tap];
					}
				}
				rowsBlurred[offset + boxColumn * SAMPLES_PER_CELL + phase] = sum;
			}
		}
	}

	const result = new Float32Array(width * box.rows * SAMPLES_PER_CELL);
	for (let boxRow = 0; boxRow < box.rows; boxRow++) {
		for (let phase = 0; phase < SAMPLES_PER_CELL; phase++) {
			const kernel = kernels[phase];
			const offset = (boxRow * SAMPLES_PER_CELL + phase) * width;
			for (let tap = 0; tap < taps; tap++) {
				const source = boxRow + tap - PHASE_REACH;
				const weight = kernel[tap];
				if (source < 0 || source >= box.rows) continue;
				if (weight === 0 || isRowCovered[source] === 0) continue;

				const sourceOffset = source * width;
				for (let x = 0; x < width; x++) {
					result[offset + x] += weight * rowsBlurred[sourceOffset + x];
				}
			}
		}
	}
	return result;
}

const maskCoverages = new WeakMap<InkMask, Float32Array>();
/** {@link coverage} of the mask over the box, blurred over the whole grid once per mask. */
function maskCoverage(mask: InkMask, box: FieldBox) {
	const whole: FieldBox = {
		firstColumn: -FIELD_PADDING_CELLS,
		firstRow: -FIELD_PADDING_CELLS,
		columns: INK_GRID.columns + FIELD_PADDING_CELLS * 2,
		rows: INK_GRID.rows + FIELD_PADDING_CELLS * 2,
	};
	let field = maskCoverages.get(mask);
	if (!field) {
		field = coverage(whole, (index) => mask[index] === 1);
		maskCoverages.set(mask, field);
	}

	const wholeWidth = whole.columns * SAMPLES_PER_CELL;
	const width = box.columns * SAMPLES_PER_CELL;
	const left = (box.firstColumn - whole.firstColumn) * SAMPLES_PER_CELL;
	const top = (box.firstRow - whole.firstRow) * SAMPLES_PER_CELL;
	const cropped = new Float32Array(width * box.rows * SAMPLES_PER_CELL);
	for (let y = 0; y < box.rows * SAMPLES_PER_CELL; y++) {
		const start = (top + y) * wholeWidth + left;
		cropped.set(field.subarray(start, start + width), y * width);
	}
	return cropped;
}

let cachedPhaseKernels: Float32Array[] | null = null;
/**
 * The Gaussian kernel summed per cell: for a sample `phase` samples into its cell, the weight of
 * each cell from {@link PHASE_REACH} before it to as many after it.
 */
function phaseKernels() {
	if (!cachedPhaseKernels) {
		const weights = Array.from({ length: BLUR_RADIUS * 2 + 1 }, (_, i) =>
			Math.exp(-((i - BLUR_RADIUS) ** 2) / (2 * BLUR_SIGMA ** 2)),
		);
		const sum = weights.reduce((total, weight) => total + weight, 0);
		cachedPhaseKernels = Array.from(
			{ length: SAMPLES_PER_CELL },
			(_, phase) => {
				const kernel = new Float32Array(PHASE_REACH * 2 + 1);
				for (let k = -BLUR_RADIUS; k <= BLUR_RADIUS; k++) {
					const cell = Math.floor((phase + k) / SAMPLES_PER_CELL);
					kernel[cell + PHASE_REACH] += weights[k + BLUR_RADIUS] / sum;
				}
				return kernel;
			},
		);
	}
	return cachedPhaseKernels;
}

/**
 * Marching squares: the closed lines where the field crosses zero, in sample coordinates,
 * positive being inside. The field must be negative all along its edges. Each square's corners
 * are walked clockwise, and a line runs from where the walk leaves the inside to where it
 * enters it again, so a crossing on an edge ends the line of one square and starts the line of
 * the next, chaining them into loops.
 */
function traceOutlines(field: Float32Array, width: number, height: number) {
	const horizontalEdges = width * height;
	const edgeOf = {
		horizontal: (x: number, y: number) => y * width + x,
		vertical: (x: number, y: number) => horizontalEdges + y * width + x,
	};
	/** Only the edges the lines cross, few next to the field's samples. */
	const next = new Map<number, number>();
	const points = new Map<number, Point>();

	const value = (x: number, y: number) => field[y * width + x];
	const setPoint = (edge: number, a: Point, b: Point) => {
		const va = value(a[0], a[1]);
		const vb = value(b[0], b[1]);
		const t = va / (va - vb);
		points.set(edge, [
			Math.fround(a[0] + (b[0] - a[0]) * t),
			Math.fround(a[1] + (b[1] - a[1]) * t),
		]);
	};

	for (let y = 0; y + 1 < height; y++) {
		for (let x = 0; x + 1 < width; x++) {
			const isTopLeftInside = field[y * width + x] > 0;
			if (
				isTopLeftInside === field[y * width + x + 1] > 0 &&
				isTopLeftInside === field[(y + 1) * width + x + 1] > 0 &&
				isTopLeftInside === field[(y + 1) * width + x] > 0
			) {
				continue;
			}

			const corners: Point[] = [
				[x, y],
				[x + 1, y],
				[x + 1, y + 1],
				[x, y + 1],
			];
			const edges = [
				edgeOf.horizontal(x, y),
				edgeOf.vertical(x + 1, y),
				edgeOf.horizontal(x, y + 1),
				edgeOf.vertical(x, y),
			];
			const crossings: Array<{ edge: number; isExit: boolean }> = [];
			for (let side = 0; side < 4; side++) {
				const a = corners[side];
				const b = corners[(side + 1) % 4];
				const isAInside = value(a[0], a[1]) > 0;
				if (isAInside === value(b[0], b[1]) > 0) continue;

				setPoint(edges[side], a, b);
				crossings.push({ edge: edges[side], isExit: isAInside });
			}
			if (crossings.length === 0) continue;

			// a saddle joins its two inside corners when the square's centre is inside
			const isCenterInside =
				corners.reduce((sum, [cx, cy]) => sum + value(cx, cy), 0) > 0;
			for (let i = 0; i < crossings.length; i++) {
				if (!crossings[i].isExit) continue;
				const offset = isCenterInside ? 1 : crossings.length - 1;
				const entry = crossings[(i + offset) % crossings.length];
				next.set(crossings[i].edge, entry.edge);
			}
		}
	}

	const outlines: Point[][] = [];
	for (const start of [...next.keys()].sort((a, b) => a - b)) {
		const polygon: Point[] = [];
		let edge = start;
		let following = next.get(edge);
		while (following !== undefined) {
			polygon.push(points.get(edge)!);
			next.delete(edge);
			edge = following;
			following = next.get(edge);
		}
		if (polygon.length >= 3) outlines.push(polygon);
	}
	return outlines;
}

/** The cell of `cells` nearest to the middle of them all. */
function middleOf(cells: number[]) {
	const columnOf = (index: number) => index % INK_GRID.columns;
	const rowOf = (index: number) => Math.floor(index / INK_GRID.columns);
	const column =
		cells.reduce((sum, index) => sum + columnOf(index), 0) / cells.length;
	const row =
		cells.reduce((sum, index) => sum + rowOf(index), 0) / cells.length;

	let nearest = cells[0];
	let nearestDistance = Number.POSITIVE_INFINITY;
	for (const index of cells) {
		const distance = Math.hypot(columnOf(index) - column, rowOf(index) - row);
		if (distance < nearestDistance) {
			nearest = index;
			nearestDistance = distance;
		}
	}
	return nearest;
}

/**
 * How far in cells every cell of the grid is from the nearest source cell, straight and diagonal
 * steps counted by their length (a two pass chamfer distance).
 */
function distancesFrom(isSource: (index: number) => boolean) {
	const { columns, rows } = INK_GRID;
	const distances = Float32Array.from({ length: columns * rows }, (_, index) =>
		isSource(index) ? 0 : Number.POSITIVE_INFINITY,
	);
	const relax = (index: number, column: number, row: number, step: 1 | -1) => {
		for (const [columnStep, rowStep, length] of CHAMFER_STEPS) {
			const neighbourColumn = column - columnStep * step;
			const neighbourRow = row - rowStep * step;
			if (
				neighbourColumn < 0 ||
				neighbourColumn >= columns ||
				neighbourRow < 0 ||
				neighbourRow >= rows
			) {
				continue;
			}

			distances[index] = Math.min(
				distances[index],
				distances[neighbourRow * columns + neighbourColumn] + length,
			);
		}
	};

	for (let row = 0; row < rows; row++) {
		for (let column = 0; column < columns; column++) {
			relax(row * columns + column, column, row, 1);
		}
	}
	for (let row = rows - 1; row >= 0; row--) {
		for (let column = columns - 1; column >= 0; column--) {
			relax(row * columns + column, column, row, -1);
		}
	}
	return distances;
}
