import { afterEach, describe, expect, test } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanInk from "../core/PlanInk";
import * as BoardView from "./BoardView";
import * as InkLayer from "./InkLayer";
import * as Konva from "./Konva";

/** The map: a box of the stage, all of it under team A's ink. */
const MAP = { x: 20, y: 20, width: 360, height: 260 };
const INKABLE_SIDE: PlanDocument.Point = [100, 150];
const UNINKABLE_SIDE: PlanDocument.Point = [300, 150];

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
});

function setUp() {
	const container = window.document.createElement("div");
	window.document.body.append(container);
	const stage = new Konva.Stage({ container, width: 400, height: 300 });
	const parent = new Konva.Layer({ listening: false });
	const overlay = new Konva.Layer({ listening: false });
	stage.add(parent, overlay);

	const plan = PlanDocument.empty({ stageId: 0, mode: "TW" });
	const editor = PlanEditor.create({ ...plan, ink: plan.ink.map(() => 1) });
	const view = BoardView.create({ editor, isAnimated: () => false });
	const layer = InkLayer.create({ parent, overlay, editor, view });
	layer.setOutline([
		[
			[MAP.x, MAP.y],
			[MAP.x + MAP.width, MAP.y],
			[MAP.x + MAP.width, MAP.y + MAP.height],
			[MAP.x, MAP.y + MAP.height],
		],
	]);
	cleanup = () => {
		layer.destroy();
		view.destroy();
		stage.destroy();
		container.remove();
	};

	const alphaAt = ([x, y]: PlanDocument.Point) => {
		parent.draw();
		const canvas = container.querySelector("canvas")!;
		const scale = canvas.width / stage.width();
		return canvas.getContext("2d")!.getImageData(x * scale, y * scale, 1, 1)
			.data[3];
	};

	const brush = overlay.getChildren()[0] as Konva.Circle;

	return { layer, brush, alphaAt };
}

/** A mask of the map at half its size: ink sticks to its left half only. */
async function leftHalfInkable() {
	const canvas = window.document.createElement("canvas");
	canvas.width = MAP.width / 2;
	canvas.height = MAP.height / 2;
	const context = canvas.getContext("2d")!;
	context.fillStyle = "#ffffff";
	context.fillRect(0, 0, canvas.width / 2, canvas.height);

	const image = new window.Image();
	image.src = canvas.toDataURL();
	await image.decode();
	return { image, box: MAP };
}

describe("InkLayer.create", () => {
	test("colours everything inside the outline of a map without a mask", () => {
		const { alphaAt } = setUp();

		expect(alphaAt(INKABLE_SIDE)).toBeGreaterThan(0);
		expect(alphaAt(UNINKABLE_SIDE)).toBeGreaterThan(0);
		expect(alphaAt([MAP.x - 10, 150])).toBe(0);
	});

	test("leaves the floor the map's mask says ink doesn't stick to as it is", async () => {
		const { layer, alphaAt } = setUp();
		const inked = alphaAt(INKABLE_SIDE);

		layer.setInkable(await leftHalfInkable());

		expect(alphaAt(INKABLE_SIDE)).toBe(inked);
		expect(alphaAt(UNINKABLE_SIDE)).toBe(0);
	});

	test("colours all of the map again once the mask is taken away", async () => {
		const { layer, alphaAt } = setUp();
		layer.setInkable(await leftHalfInkable());

		layer.setInkable(null);

		expect(alphaAt(UNINKABLE_SIDE)).toBeGreaterThan(0);
	});

	test("shows the brush as big as its size", () => {
		const { layer, brush } = setUp();

		const radiuses = (["S", "L"] as const).map((size) => {
			layer.showBrush({ center: INKABLE_SIDE, value: 1, size });
			return brush.radius();
		});

		expect(radiuses).toEqual([
			PlanInk.BRUSH_RADIUSES.S,
			PlanInk.BRUSH_RADIUSES.L,
		]);
	});
});
