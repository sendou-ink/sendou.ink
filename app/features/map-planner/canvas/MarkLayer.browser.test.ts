import { afterEach, describe, expect, test } from "vitest";
import type { Projection } from "../core/MapProjection";
import * as PlanDocument from "../core/PlanDocument";
import type { MapMark } from "../core/PlanMap";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";
import * as MarkLayer from "./MarkLayer";

/** Straight from above, ten map pixels a world unit, the world's origin in the middle of the stage. */
const PROJECTION: Projection = {
	scale: 10,
	yaw: 0,
	tilt: 0,
	origin: [100, 100],
};
const CENTRE = [100, 100] as const;

const markAtCentre = (kind: MapMark["kind"]): MapMark => ({
	kind,
	team: 1,
	at: [0, 0, 0],
	yaw: 0,
});

/** A cube of 3 units around where its mark stands. */
const CUBE = {
	outline: [
		[1.5, 1.5],
		[1.5, -1.5],
		[-1.5, -1.5],
		[-1.5, 1.5],
	] as Array<[number, number]>,
	bottom: 0,
	top: 3,
};

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
});

/** A mark layer on a stage of its own, and what it has drawn at a point of the stage. */
async function setUp(
	marks: MapMark[],
	objective: PlanDocument.PlanObjective = PlanDocument.emptyObjective("RM"),
) {
	const container = window.document.createElement("div");
	window.document.body.append(container);
	const stage = new Konva.Stage({ container, width: 200, height: 200 });
	const parent = new Konva.Layer({ listening: false });
	stage.add(parent);
	cleanup = () => {
		stage.destroy();
		container.remove();
	};

	const document: PlanDocument.PlanDocument = {
		...PlanDocument.empty({ stageId: 0, mode: objective.mode }),
		objective,
	};
	const shown: {
		document: PlanDocument.PlanDocument;
		leaving: ReturnType<BoardView["leaving"]>;
	} = { document, leaving: null };
	const view: BoardView = {
		getDocument: () => shown.document,
		leaving: () => shown.leaving,
		landing: () => null,
		subscribe: () => () => {},
		settle: () => {},
		destroy: () => {},
	};
	const layer = MarkLayer.create({ parent, view });
	layer.setMarks(marks, PROJECTION);
	await layer.ready;

	const pixelAt = (x: number, y: number) => {
		parent.draw();
		const canvas = container.querySelector("canvas")!;
		const scale = canvas.width / stage.width();
		const [red, green, blue, alpha] = canvas
			.getContext("2d")!
			.getImageData(x * scale, y * scale, 1, 1).data;
		return { red, green, blue, alpha };
	};

	return { layer, pixelAt, shown };
}

/** Team B's default yellow, give or take the shading. */
const isYellow = ({
	red,
	green,
	blue,
}: {
	red: number;
	green: number;
	blue: number;
}) => red > 180 && green > 140 && blue < 90;

describe("MarkLayer", () => {
	test("draws a checkpoint in its team's colour around a dark hole", async () => {
		const { pixelAt } = await setUp([markAtCentre("checkpoint")]);

		expect(isYellow(pixelAt(CENTRE[0] + 15, CENTRE[1]))).toBe(true);
		expect(pixelAt(CENTRE[0], CENTRE[1])).toMatchObject({
			red: 18,
			green: 18,
			blue: 18,
			alpha: 255,
		});
	});

	test("rings a checkpoint in its team's colour", async () => {
		const { pixelAt } = await setUp([markAtCentre("checkpoint")]);

		expect(pixelAt(CENTRE[0] + 50.5, CENTRE[1]).alpha).toBe(255);
		expect(pixelAt(CENTRE[0] + 40, CENTRE[1]).alpha).toBe(0);
	});

	test("draws a spawner's picture over a plate of its team's colour", async () => {
		const { pixelAt } = await setUp([markAtCentre("spawn")]);

		// the picture's middle is light, the plate shows through beside it
		const middle = pixelAt(CENTRE[0], CENTRE[1]);
		expect(Math.min(middle.red, middle.green, middle.blue)).toBeGreaterThan(
			200,
		);
		expect(isYellow(pixelAt(CENTRE[0] + 5, CENTRE[1]))).toBe(true);
	});

	test("draws both of a team's checkpoints shut and grey once one of them is cleared", async () => {
		const other: MapMark = { ...markAtCentre("checkpoint"), at: [-7, 0, -7] };
		const { pixelAt } = await setUp([other, markAtCentre("checkpoint")], {
			mode: "RM",
			clearedCheckpoints: ["1-0"],
			rainmaker: null,
		});

		const collar = pixelAt(CENTRE[0] + 15, CENTRE[1]);
		expect(isYellow(collar)).toBe(false);
		expect(collar.red).toBe(collar.blue);
		expect(pixelAt(CENTRE[0] + 50.5, CENTRE[1]).alpha).toBe(0);
	});

	test("a checkpoint cleared on the tab switched to fades from its team's colour to its cleared look", async () => {
		const uncleared = PlanDocument.emptyObjective("RM");
		const cleared: PlanDocument.PlanObjective = {
			mode: "RM",
			clearedCheckpoints: ["1-0"],
			rainmaker: null,
		};
		const { pixelAt, shown } = await setUp(
			[markAtCentre("checkpoint")],
			uncleared,
		);
		const collar = () => pixelAt(CENTRE[0] + 15, CENTRE[1]);
		const left = shown.document;
		const start = collar();

		shown.document = { ...left, objective: cleared };
		shown.leaving = { document: left, progress: 0.5 };
		const halfway = collar();
		shown.leaving = null;
		const end = collar();

		expect(end).not.toEqual(start);
		expect(halfway.alpha).toBe(255);
		for (const channel of ["red", "green", "blue"] as const) {
			const [low, high] = [start[channel], end[channel]].sort((a, b) => a - b);
			expect(halfway[channel]).toBeGreaterThanOrEqual(low);
			expect(halfway[channel]).toBeLessThanOrEqual(high);
		}
		expect(halfway).not.toEqual(start);
		expect(halfway).not.toEqual(end);
	});

	test("draws a mark looking the same on both tabs as it is, all through the switch", async () => {
		const { pixelAt, shown } = await setUp([markAtCentre("checkpoint")]);
		const start = pixelAt(CENTRE[0] + 15, CENTRE[1]);

		shown.leaving = {
			document: {
				...shown.document,
				objective: PlanDocument.emptyObjective("RM"),
			},
			progress: 0.5,
		};

		expect(pixelAt(CENTRE[0] + 15, CENTRE[1])).toEqual(start);
	});

	test("finds the basket whose ring a point is in, in Clam Blitz only", async () => {
		const inClamBlitz = await setUp(
			[markAtCentre("basket")],
			PlanDocument.emptyObjective("CB"),
		);
		expect(inClamBlitz.layer.basketAt([CENTRE[0] + 30, CENTRE[1]])).toBe(1);
		expect(inClamBlitz.layer.basketAt([CENTRE[0] + 70, CENTRE[1]])).toBeNull();
		expect(inClamBlitz.layer.checkpointAt([CENTRE[0], CENTRE[1]])).toBeNull();
		cleanup?.();

		const inRainmaker = await setUp([markAtCentre("basket")]);
		expect(inRainmaker.layer.basketAt([CENTRE[0], CENTRE[1]])).toBeNull();
	});

	test("draws an open basket without its ball: a hole in a rim", async () => {
		const shut = await setUp(
			[markAtCentre("basket")],
			PlanDocument.emptyObjective("CB"),
		);
		// well inside the ball, outside the open basket's rim
		const onBall: [number, number] = [CENTRE[0] + 28, CENTRE[1]];
		expect(shut.pixelAt(...onBall).alpha).toBeGreaterThan(200);
		cleanup?.();

		const open = await setUp([markAtCentre("basket")], {
			mode: "CB",
			openBasket: 1,
		});
		expect(open.pixelAt(...onBall).alpha).toBe(0);
		expect(isYellow(open.pixelAt(CENTRE[0] + 17.5, CENTRE[1]))).toBe(true);
		expect(open.pixelAt(CENTRE[0], CENTRE[1]).red).toBeLessThan(60);
	});

	test("draws an ink rail as a line in the colour of the team on whose side it is", async () => {
		const { pixelAt } = await setUp([
			{ ...markAtCentre("rail"), path: [[6, 0, 0]] },
		]);

		expect(isYellow(pixelAt(CENTRE[0] + 30, CENTRE[1]))).toBe(true);
		expect(pixelAt(CENTRE[0] + 30, CENTRE[1] + 6).alpha).toBe(0);
	});

	test("draws an ink rail in a dark casing, over a sponge listed after it", async () => {
		const { pixelAt } = await setUp([
			{ ...markAtCentre("rail"), path: [[6, 0, 0]] },
			{ ...markAtCentre("sponge"), solid: CUBE },
		]);

		// the casing around the rail's head dot, which lies on the sponge's top
		const casing = pixelAt(CENTRE[0] + 4, CENTRE[1] + 4);
		expect(casing.alpha).toBe(255);
		expect(isYellow(casing)).toBe(false);
		expect(isYellow(pixelAt(CENTRE[0] + 3, CENTRE[1]))).toBe(true);
	});

	test("draws a sponge and a bunker as the solids their data gives", async () => {
		const solid = CUBE;
		const sponge = await setUp([{ ...markAtCentre("sponge"), solid }]);
		expect(isYellow(sponge.pixelAt(CENTRE[0], CENTRE[1]))).toBe(true);
		expect(sponge.pixelAt(CENTRE[0] + 20, CENTRE[1]).alpha).toBe(0);
		cleanup?.();

		const bunker = await setUp([
			{ ...markAtCentre("bunker"), team: null, solid },
		]);
		const top = bunker.pixelAt(CENTRE[0], CENTRE[1]);
		expect(top.alpha).toBe(255);
		expect(top.red).toBe(top.green);
	});

	test("leaves out what the map's data says the stage hides of a solid", async () => {
		const solid = {
			outline: [
				[1.5, 1.5],
				[1.5, -1.5],
				[-1.5, -1.5],
				[-1.5, 1.5],
			] as Array<[number, number]>,
			bottom: 0,
			top: 3,
		};
		// a wall in front of the solid's right half
		const hidden: Array<Array<[number, number]>> = [
			[
				[CENTRE[0], CENTRE[1] - 30],
				[CENTRE[0] + 30, CENTRE[1] - 30],
				[CENTRE[0] + 30, CENTRE[1] + 30],
				[CENTRE[0], CENTRE[1] + 30],
			],
		];
		const { pixelAt } = await setUp([
			{ ...markAtCentre("sponge"), solid, hidden },
			{ ...markAtCentre("goal"), at: [-7, 0, -7] },
		]);

		expect(isYellow(pixelAt(CENTRE[0] - 8, CENTRE[1]))).toBe(true);
		expect(pixelAt(CENTRE[0] + 8, CENTRE[1]).alpha).toBe(0);
		// the mark after it is drawn whole again
		expect(pixelAt(CENTRE[0] - 70, CENTRE[1] - 70).alpha).toBe(255);
	});

	test("a kind switched off isn't drawn and takes no clicks, the other kinds staying", async () => {
		const { layer, pixelAt } = await setUp(
			[markAtCentre("basket"), { ...markAtCentre("goal"), at: [-7, 0, -7] }],
			PlanDocument.emptyObjective("CB"),
		);
		expect(layer.basketAt([...CENTRE])).toBe(1);

		layer.setKindShown("basket", false);
		expect(pixelAt(CENTRE[0], CENTRE[1]).alpha).toBe(0);
		expect(layer.basketAt([...CENTRE])).toBeNull();
		expect(pixelAt(CENTRE[0] - 70, CENTRE[1] - 70).alpha).toBe(255);

		layer.setKindShown("basket", true);
		expect(pixelAt(CENTRE[0], CENTRE[1]).alpha).toBeGreaterThan(200);
	});

	test("draws nothing while hidden", async () => {
		const { layer, pixelAt } = await setUp([markAtCentre("goal")]);
		expect(pixelAt(CENTRE[0], CENTRE[1]).alpha).toBe(255);

		layer.setShown(false);

		expect(pixelAt(CENTRE[0], CENTRE[1]).alpha).toBe(0);
	});

	test("draws nothing for a map without a projection", async () => {
		const { layer, pixelAt } = await setUp([markAtCentre("goal")]);

		layer.setMarks([markAtCentre("goal")], null);

		expect(pixelAt(CENTRE[0], CENTRE[1]).alpha).toBe(0);
	});
});
