import { describe, expect, test } from "vitest";
import outlineOfZonesOfSturgeonShipyard from "../maps/0-SZ.json";
import * as PlanDocument from "./PlanDocument";
import { INK_CELL_SIZE, INK_GRID, type Point } from "./PlanDocument";
import * as PlanEncoding from "./PlanEncoding";
import * as PlanInk from "./PlanInk";
import * as PlanOperation from "./PlanOperation";

/** Cells 2–5 of rows 2–5, a 4×4 block, with the cell at column 3 of row 3 cut out. */
const SQUARE_WITH_HOLE: Point[][] = [
	[
		[40, 40],
		[120, 40],
		[120, 120],
		[40, 120],
	],
	[
		[65, 65],
		[75, 65],
		[75, 75],
		[65, 75],
	],
];

const cellIndex = (column: number, row: number) =>
	row * INK_GRID.columns + column;

const cellCenter = (column: number, row: number): Point => [
	(column + 0.5) * INK_CELL_SIZE,
	(row + 0.5) * INK_CELL_SIZE,
];

const everyCell = (mask: PlanInk.InkMask) =>
	[...mask.keys()].filter((index) => mask[index] === 1);

describe("PlanInk.maskOf", () => {
	test("has the cells covering the outline, slivers included", () => {
		const mask = PlanInk.maskOf([
			[
				[40, 40],
				[101, 40],
				[101, 79],
				[40, 79],
			],
		]);

		expect(everyCell(mask)).toEqual([
			cellIndex(2, 2),
			cellIndex(3, 2),
			cellIndex(4, 2),
			cellIndex(5, 2),
			cellIndex(2, 3),
			cellIndex(3, 3),
			cellIndex(4, 3),
			cellIndex(5, 3),
		]);
	});

	test("keeps a cell only partly cut by a hole", () => {
		const mask = PlanInk.maskOf(SQUARE_WITH_HOLE);

		expect(mask[cellIndex(3, 3)]).toBe(1);
		expect(everyCell(mask)).toHaveLength(16);
	});

	test("leaves out a cell entirely inside a hole", () => {
		const mask = PlanInk.maskOf([
			SQUARE_WITH_HOLE[0],
			[
				[60, 60],
				[80, 60],
				[80, 80],
				[60, 80],
			],
		]);

		expect(mask[cellIndex(3, 3)]).toBe(0);
		expect(everyCell(mask)).toHaveLength(15);
	});
});

describe("PlanInk.paint", () => {
	const mask = PlanInk.maskOf([
		[
			[0, 0],
			[400, 0],
			[400, 400],
			[0, 400],
		],
	]);

	const painted = (
		document: PlanDocument.PlanDocument,
		args: Omit<Parameters<typeof PlanInk.paint>[1], "mask">,
	) => {
		let result = document;
		for (const operation of PlanInk.paint(document, { ...args, mask })) {
			result = PlanOperation.apply(result, operation).document;
		}
		return result;
	};

	test("paints a round dab of cells", () => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(5, 5),
			to: cellCenter(5, 5),
			value: 1,
		});

		expect(plan.ink[cellIndex(5, 5)]).toBe(1);
		expect(plan.ink[cellIndex(5 + 3, 5 + 1)]).toBe(1);
		expect(plan.ink[cellIndex(5 + 3, 5 + 2)]).toBe(0);
		expect(plan.ink[cellIndex(5 + 4, 5)]).toBe(0);
		expect(plan.ink.filter((cell) => cell === 1)).toHaveLength(37);
	});

	test("paints along the line between two points", () => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(4, 4),
			to: cellCenter(14, 4),
			value: 2,
		});

		for (let column = 4; column <= 14; column++) {
			expect(plan.ink[cellIndex(column, 4)]).toBe(2);
		}
	});

	test("paints only inside the mask", () => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(19, 19),
			to: cellCenter(19, 19),
			value: 1,
		});

		expect(plan.ink[cellIndex(19, 19)]).toBe(1);
		expect(plan.ink[cellIndex(20, 19)]).toBe(0);
		expect(plan.ink[cellIndex(19, 20)]).toBe(0);
	});

	test("erases back to neutral, setting only the cells that change", () => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(5, 5),
			to: cellCenter(5, 5),
			value: 1,
		});

		const operations = PlanInk.paint(plan, {
			from: cellCenter(3, 5),
			to: cellCenter(3, 5),
			value: 0,
			mask,
		});

		expect(operations).toHaveLength(1);
		expect(
			operations[0].type === "setInk" &&
				operations[0].cells.every(([index]) => plan.ink[index] === 1),
		).toBe(true);
		expect(
			PlanInk.paint(plan, {
				from: cellCenter(5, 5),
				to: cellCenter(5, 5),
				value: 1,
				mask,
			}),
		).toEqual([]);
	});
});

describe("PlanInk.outlinesOf", () => {
	const inkWith = (
		cells: Array<[column: number, row: number, value: 1 | 2]>,
	) => {
		const ink = PlanDocument.empty({ stageId: 0, mode: "SZ" }).ink;
		for (const [column, row, value] of cells)
			ink[cellIndex(column, row)] = value;
		return ink;
	};

	const block = (
		left: number,
		top: number,
		size: number,
		value: 1 | 2,
	): Array<[number, number, 1 | 2]> =>
		Array.from({ length: size * size }, (_, i) => [
			left + (i % size),
			top + Math.floor(i / size),
			value,
		]);

	const boxOf = (polygon: Point[]) => ({
		left: Math.min(...polygon.map(([x]) => x)),
		right: Math.max(...polygon.map(([x]) => x)),
		top: Math.min(...polygon.map(([, y]) => y)),
		bottom: Math.max(...polygon.map(([, y]) => y)),
	});

	test("has none without ink", () => {
		expect(PlanInk.outlinesOf(inkWith([]), null)).toEqual([[], []]);
	});

	test("traces a block of cells as one blob around it", () => {
		const [outlines] = PlanInk.outlinesOf(inkWith(block(10, 10, 4, 1)), null);

		expect(outlines).toHaveLength(1);
		const box = boxOf(outlines[0]);
		expect(box.left).toBeCloseTo(200, -1);
		expect(box.right).toBeCloseTo(280, -1);
		expect(box.top).toBeCloseTo(200, -1);
		expect(box.bottom).toBeCloseTo(280, -1);
	});

	test("rounds the corners of a block", () => {
		const [[outline]] = PlanInk.outlinesOf(inkWith(block(10, 10, 4, 1)), null);
		const nearestToCorner = Math.min(
			...outline.map(([x, y]) => Math.hypot(x - 200, y - 200)),
		);

		expect(nearestToCorner).toBeGreaterThan(3);
	});

	test("keeps a single cell of the map with no map around it", () => {
		const mask = PlanInk.maskOf([
			[
				[200, 200],
				[220, 200],
				[220, 220],
				[200, 220],
			],
		]);

		expect(PlanInk.outlinesOf(inkWith([[10, 10, 2]]), mask)[1]).toHaveLength(1);
	});

	test("keeps a line one cell wide", () => {
		const line = block(10, 10, 6, 1).filter(([, row]) => row === 12);

		expect(PlanInk.outlinesOf(inkWith(line), null)[0]).toHaveLength(1);
	});

	test("traces the hole of a ring as an outline of its own", () => {
		const ring = block(10, 10, 7, 1).filter(
			([column, row]) => column < 12 || column > 14 || row < 12 || row > 14,
		);

		expect(PlanInk.outlinesOf(inkWith(ring), null)[0]).toHaveLength(2);
	});

	test("lets the teams' ink meet on the same line", () => {
		const ink = inkWith([...block(10, 10, 4, 1), ...block(14, 10, 4, 2)]);
		const [[teamA], [teamB]] = PlanInk.outlinesOf(ink, null);

		const sharedLine = (polygon: Point[]) =>
			polygon
				.filter(([x, y]) => Math.abs(x - 280) < 1 && y > 220 && y < 260)
				.map(([, y]) => y)
				.sort((a, b) => a - b);

		expect(sharedLine(teamA).length).toBeGreaterThan(0);
		expect(sharedLine(teamA)).toEqual(sharedLine(teamB));
	});
});

test("keeps a map fully painted by both teams small", () => {
	const mask = PlanInk.maskOf(
		outlineOfZonesOfSturgeonShipyard.outline as Point[][],
	);
	const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
	plan.ink = plan.ink.map((_, index) => {
		if (mask[index] === 0) return 0;
		return index % INK_GRID.columns < INK_GRID.columns / 2 ? 1 : 2;
	});

	expect(PlanEncoding.encode(plan).length).toBe(372);
	expect(PlanEncoding.toUrlParam(plan).length).toBe(274);
});
