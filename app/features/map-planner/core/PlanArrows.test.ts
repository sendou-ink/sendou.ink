import { describe, expect, test } from "vitest";
import * as PlanArrows from "./PlanArrows";
import * as PlanDocument from "./PlanDocument";

const ARROW: PlanDocument.ArrowDrawing = {
	id: "arrow",
	type: "arrow",
	color: "#ffffff",
	size: "M",
	from: [100, 100],
	to: [500, 100],
};

describe("PlanArrows.pathOf", () => {
	test("is the straight line between the ends of a straight arrow", () => {
		expect(PlanArrows.pathOf(board(), ARROW)).toEqual([
			[100, 100],
			[500, 100],
		]);
	});

	test("curves a bent arrow through its middle, to the right of its way", () => {
		const path = PlanArrows.pathOf(board(), { ...ARROW, bend: 80 });

		expect(path[0]).toEqual([100, 100]);
		expect(path.at(-1)).toEqual([500, 100]);
		expect(path[(path.length - 1) / 2]).toEqual([300, 180]);
		expect(path.every(([, y]) => y >= 100 && y <= 180)).toBe(true);
	});

	test("draws an attached end at its piece, cut where the curve leaves it", () => {
		const document = board();
		document.slots[2] = {
			...PlanDocument.newPlayer(40),
			position: [700, 300],
		};
		document.markers = [
			{ id: "mrk1", kind: "sub", owner: 2, position: [200, 300] },
		];

		const path = PlanArrows.pathOf(document, {
			...ARROW,
			fromPiece: { type: "marker", id: "mrk1" },
			toPiece: { type: "player", slot: 2 },
		});

		expect(path[0][0]).toBeCloseTo(200 + 17 + 6);
		expect(path[0][1]).toBeCloseTo(300);
		expect(path.at(-1)![0]).toBeCloseTo(700 - 32 - 6);
		expect(path.at(-1)![1]).toBeCloseTo(300);
	});

	test("keeps where an end was put while its piece is off the map", () => {
		const document = board();
		document.slots[2] = {
			...PlanDocument.newPlayer(40),
			position: [700, 300],
			hidden: true,
		};

		expect(
			PlanArrows.pathOf(document, {
				...ARROW,
				fromPiece: { type: "marker", id: "removed" },
				toPiece: { type: "player", slot: 2 },
			}),
		).toEqual([
			[100, 100],
			[500, 100],
		]);
	});

	test("isn't cut when the pieces of both ends overlap", () => {
		const document = board();
		document.slots[0] = { ...PlanDocument.newPlayer(40), position: [300, 300] };
		document.slots[1] = { ...PlanDocument.newPlayer(40), position: [320, 300] };

		expect(
			PlanArrows.pathOf(document, {
				...ARROW,
				fromPiece: { type: "player", slot: 0 },
				toPiece: { type: "player", slot: 1 },
			}),
		).toEqual([
			[300, 300],
			[320, 300],
		]);
	});
});

describe("PlanArrows.bendTowards", () => {
	test.each<{ why: string; point: PlanDocument.Point; expected: number }>([
		{ why: "a point right of the way", point: [300, 160], expected: 60 },
		{ why: "a point left of the way", point: [250, 70], expected: -30 },
		{ why: "a point on the line", point: [450, 100], expected: 0 },
	])("measures the distance from the line for $why", ({ point, expected }) => {
		expect(PlanArrows.bendTowards(board(), ARROW, point)).toBeCloseTo(expected);
	});
});

describe("PlanArrows.pieceAt", () => {
	test("finds a token over a marker under it, the last marker over earlier ones", () => {
		const document = board();
		document.slots[5] = { ...PlanDocument.newPlayer(40), position: [400, 400] };
		document.markers = [
			{ id: "under", kind: "sub", owner: 5, position: [600, 400] },
			{ id: "over", kind: "sub", owner: 5, position: [605, 400] },
			{ id: "onToken", kind: "sub", owner: 5, position: [410, 400] },
		];

		expect(PlanArrows.pieceAt(document, [405, 400])).toEqual({
			type: "player",
			slot: 5,
		});
		expect(PlanArrows.pieceAt(document, [602, 400])).toEqual({
			type: "marker",
			id: "over",
		});
		expect(PlanArrows.pieceAt(document, [800, 400])).toBeNull();
	});

	test("leaves out hidden tokens", () => {
		const document = board();
		document.slots[0] = {
			...PlanDocument.newPlayer(40),
			position: [400, 400],
			hidden: true,
		};

		expect(PlanArrows.pieceAt(document, [400, 400])).toBeNull();
	});
});

function board() {
	return PlanDocument.empty({ stageId: 0, mode: "SZ" });
}
