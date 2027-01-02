import { describe, expect, test } from "vitest";
import outlineOfZonesOfSturgeonShipyard from "../maps/0-SZ.json";
import { planOf } from "../tests/fixtures";
import * as PlanDocument from "./PlanDocument";
import {
	INK_CELL_SIZE,
	INK_GRID,
	type InkCell,
	type Point,
} from "./PlanDocument";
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
			size: "M",
		});

		expect(plan.ink[cellIndex(5, 5)]).toBe(1);
		expect(plan.ink[cellIndex(5 + 3, 5 + 1)]).toBe(1);
		expect(plan.ink[cellIndex(5 + 3, 5 + 2)]).toBe(0);
		expect(plan.ink[cellIndex(5 + 4, 5)]).toBe(0);
		expect(plan.ink.filter((cell) => cell === 1)).toHaveLength(37);
	});

	test.each([
		{ size: "S", cells: 21 },
		{ size: "M", cells: 37 },
		{ size: "L", cells: 97 },
	] as const)("a dab of size $size covers $cells cells", ({ size, cells }) => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(8, 8),
			to: cellCenter(8, 8),
			value: 1,
			size,
		});

		expect(plan.ink.filter((cell) => cell === 1)).toHaveLength(cells);
	});

	test("the smallest brush's line is drawn about as wide as the brush", () => {
		const { ink } = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(4, 10),
			to: cellCenter(15, 10),
			value: 1,
			size: "S",
		});

		const [outlines] = PlanInk.outlinesOf(ink, null);

		expect(outlines).toHaveLength(1);
		const ys = outlines[0].map(([, y]) => y);
		expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(
			PlanInk.BRUSH_RADIUSES.S * 2 * 0.9,
		);
	});

	test("paints along the line between two points", () => {
		const plan = painted(PlanDocument.empty({ stageId: 0, mode: "SZ" }), {
			from: cellCenter(4, 4),
			to: cellCenter(14, 4),
			value: 2,
			size: "M",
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
			size: "M",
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
			size: "M",
		});

		const operations = PlanInk.paint(plan, {
			from: cellCenter(3, 5),
			to: cellCenter(3, 5),
			value: 0,
			size: "M",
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
				size: "M",
				mask,
			}),
		).toEqual([]);
	});
});

describe("PlanInk.shareIn", () => {
	/** Cells 2–5 of rows 2–5: 16 cells. */
	const AREA = SQUARE_WITH_HOLE[0];
	const inked = (cells: Array<[number, number]>, value: InkCell) => {
		const ink = PlanDocument.empty({ stageId: 0, mode: "SZ" }).ink;
		for (const [column, row] of cells) ink[cellIndex(column, row)] = value;
		return ink;
	};

	test.each([
		{ why: "none of it", cells: [], share: 0 },
		{
			why: "a quarter of its cells",
			cells: [
				[2, 2],
				[3, 2],
				[2, 3],
				[3, 3],
			],
			share: 0.25,
		},
		{
			why: "cells outside it too",
			cells: [
				[2, 2],
				[0, 0],
				[6, 6],
			],
			share: 1 / 16,
		},
	] as Array<{ why: string; cells: Array<[number, number]>; share: number }>)(
		"is the share of the area's cells the ink covers: $why",
		({ cells, share }) => {
			expect(PlanInk.shareIn(inked(cells, 1), AREA, 1)).toBeCloseTo(share);
		},
	);

	test("counts one value's ink only", () => {
		const ink = inked(
			[
				[2, 2],
				[3, 2],
			],
			2,
		);

		expect(PlanInk.shareIn(ink, AREA, 1)).toBe(0);
		expect(PlanInk.shareIn(ink, AREA, 2)).toBeCloseTo(2 / 16);
	});

	test("goes by the cell around its middle for an area too small to hold a cell's middle", () => {
		const sliver: Point[] = [
			[42, 42],
			[47, 42],
			[47, 47],
			[42, 47],
		];

		expect(PlanInk.shareIn(inked([[2, 2]], 1), sliver, 1)).toBe(1);
		expect(PlanInk.shareIn(inked([[3, 2]], 1), sliver, 1)).toBe(0);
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

describe("PlanInk.crawl", () => {
	const blank = () => PlanDocument.empty({ stageId: 0, mode: "SZ" }).ink;
	const at = (column: number, row: number) => row * INK_GRID.columns + column;
	/** A grid with the cells of the columns and rows given (both ends included) set to `value`. */
	const withBlock = (
		ink: InkCell[],
		[fromColumn, toColumn]: [number, number],
		[fromRow, toRow]: [number, number],
		value: InkCell,
	) =>
		ink.map((cell, index) => {
			const column = index % INK_GRID.columns;
			const row = Math.floor(index / INK_GRID.columns);
			return column >= fromColumn &&
				column <= toColumn &&
				row >= fromRow &&
				row <= toRow
				? value
				: cell;
		});

	test("is the grid left at the start and the grid shown at the end", () => {
		const from = withBlock(blank(), [10, 20], [10, 20], 1);
		const to = withBlock(blank(), [30, 50], [10, 30], 2);
		const inkAt = PlanInk.crawl(from, to);

		expect(inkAt(0)).toEqual(from);
		expect(inkAt(1)).toBe(to);
	});

	test("is the grid itself all along when nothing changes", () => {
		const ink = withBlock(blank(), [10, 20], [10, 20], 1);

		expect(PlanInk.crawl(ink, [...ink])(0.4)).toEqual(ink);
	});

	test("ink crawls forward from where its team has ink, the nearest cells first", () => {
		const from = withBlock(blank(), [10, 10], [10, 30], 1);
		const to = withBlock(blank(), [10, 30], [10, 30], 1);

		const halfway = PlanInk.crawl(from, to)(0.5);

		expect(halfway[at(15, 20)]).toBe(1);
		expect(halfway[at(19, 20)]).toBe(1);
		expect(halfway[at(21, 20)]).toBe(0);
		expect(halfway[at(30, 20)]).toBe(0);
	});

	test("ink that goes away recedes from its edge inwards", () => {
		const from = withBlock(blank(), [10, 30], [10, 30], 1);

		const halfway = PlanInk.crawl(from, blank())(0.5);

		expect(halfway[at(10, 20)]).toBe(0);
		expect(halfway[at(13, 20)]).toBe(0);
		expect(halfway[at(20, 20)]).toBe(1);
	});

	test("ink of a team that had none spreads from the middle of where it will be", () => {
		const to = withBlock(blank(), [10, 30], [10, 30], 2);

		const early = PlanInk.crawl(blank(), to)(0.3);

		expect(early[at(20, 20)]).toBe(2);
		expect(early[at(22, 21)]).toBe(2);
		expect(early[at(10, 10)]).toBe(0);
		expect(early[at(30, 20)]).toBe(0);
	});

	test("one team's ink crawls over the other's, a cell being of one of the two grids all along", () => {
		const from = withBlock(
			withBlock(blank(), [10, 20], [10, 30], 1),
			[21, 40],
			[10, 30],
			2,
		);
		const to = withBlock(blank(), [10, 40], [10, 30], 1);
		const inkAt = PlanInk.crawl(from, to);

		const halfway = inkAt(0.5);

		expect(halfway[at(25, 20)]).toBe(1);
		expect(halfway[at(38, 20)]).toBe(2);
		for (const progress of [0.1, 0.5, 0.9]) {
			const ink = inkAt(progress);
			expect(
				ink.every((cell, index) => cell === from[index] || cell === to[index]),
			).toBe(true);
		}
	});

	test("never turns a cell back on the way", () => {
		const from = withBlock(blank(), [10, 30], [10, 30], 1);
		const to = withBlock(blank(), [25, 60], [20, 45], 1);
		const inkAt = PlanInk.crawl(from, to);
		const turned = (progress: number) =>
			inkAt(progress).map((cell, index) => cell === to[index]);

		const steps = [0, 0.2, 0.4, 0.6, 0.8, 1].map(turned);

		for (const [step, cells] of steps.entries()) {
			if (step === 0) continue;
			expect(
				cells.every((isTurned, index) => isTurned || !steps[step - 1][index]),
			).toBe(true);
		}
		expect(steps[2].filter(Boolean).length).toBeGreaterThan(
			steps[1].filter(Boolean).length,
		);
	});

	test("every colour is under way from the start and in place only at the end", () => {
		const from = withBlock(blank(), [10, 60], [10, 40], 1);
		const to = withBlock(
			withBlock(blank(), [10, 57], [10, 40], 1),
			[70, 72],
			[20, 22],
			2,
		);
		const inkAt = PlanInk.crawl(from, to);

		const almostThere = inkAt(0.9);

		expect(almostThere[at(58, 25)]).toBe(1);
		expect(almostThere[at(70, 20)]).toBe(0);
		expect(inkAt(0.5)[at(71, 21)]).toBe(2);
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

	expect(PlanEncoding.encode(planOf(plan)).length).toBe(396);
	expect(PlanEncoding.toUrlParam(planOf(plan)).length).toBe(292);
});
