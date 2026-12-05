import Konva from "konva";
import { afterEach, describe, expect, test } from "vitest";
import type { Projection } from "../core/MapProjection";
import type { MapTowerData } from "../core/MapTower";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as BoardView from "./BoardView";
import * as TowerLayer from "./TowerLayer";

/** Straight from above, ten map pixels a world unit, the world's origin in the middle of the stage. */
const PROJECTION: Projection = {
	scale: 10,
	yaw: 0,
	tilt: 0,
	origin: [200, 100],
};
/** A straight track along x through the stage's middle, 16 units each way, a checkpoint halfway along each. */
const TRACK: MapTowerData = [
	{
		path: [
			[0, 0, 0],
			[8, 0, 0],
			[16, 0, 0],
		],
		checkpoints: [{ point: 1, hp: 10 }],
	},
	{
		path: [
			[0, 0, 0],
			[-8, 0, 0],
			[-16, 0, 0],
		],
		checkpoints: [{ point: 1, hp: 10 }],
	},
];
const START: PlanDocument.Point = [200, 100];
const CHECKPOINT_OF_TEAM_A: PlanDocument.Point = [280, 100];

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
});

function setUp({
	mode = "TC",
	canGrab = true,
}: {
	mode?: PlanDocument.PlanDocument["objective"]["mode"];
	canGrab?: boolean;
} = {}) {
	const container = window.document.createElement("div");
	Object.assign(container.style, { position: "fixed", left: "0", top: "0" });
	window.document.body.append(container);
	const stage = new Konva.Stage({ container, width: 400, height: 200 });
	const parent = new Konva.Layer();
	stage.add(parent);

	const editor = PlanEditor.create(PlanDocument.empty({ stageId: 0, mode }));
	const view = BoardView.create({ editor, isAnimated: () => false });
	const layer = TowerLayer.create({
		parent,
		editor,
		view,
		canGrab: () => canGrab,
	});
	layer.setTrack(TRACK, PROJECTION);
	cleanup = () => {
		layer.destroy();
		view.destroy();
		stage.destroy();
		container.remove();
	};

	/** Presses the mouse at the first point of the stage, moves it through the others and lets go at the last. */
	const drag = (points: PlanDocument.Point[]) => {
		const rect = container.getBoundingClientRect();
		const at = ([x, y]: PlanDocument.Point, buttons = 1) => ({
			bubbles: true,
			cancelable: true,
			button: 0,
			buttons,
			clientX: rect.left + x,
			clientY: rect.top + y,
		});
		const content = container.querySelector(".konvajs-content")!;
		parent.draw();
		content.dispatchEvent(new MouseEvent("mousedown", at(points[0])));
		for (const point of points.slice(1)) {
			window.dispatchEvent(new MouseEvent("mousemove", at(point)));
		}
		window.dispatchEvent(new MouseEvent("mouseup", at(points.at(-1)!, 0)));
	};
	const tower = () => {
		const { objective } = editor.getDocument();
		return objective.mode === "TC" ? objective.tower : undefined;
	};

	return { layer, editor, drag, tower };
}

describe("TowerLayer.create", () => {
	test("a drag takes the tower along its track, however far off it the pointer goes", () => {
		const { drag, tower } = setUp();

		drag([START, [230, 100], [240, 160]]);

		// 16 units of 32 is the start, 4 units on is 20 of 32
		expect(tower()).toBeCloseTo(20 / 32, 3);
	});

	test("the tower stops right at a checkpoint it is dragged close to", () => {
		const { drag, tower } = setUp();

		drag([START, [240, 100], [CHECKPOINT_OF_TEAM_A[0] - 6, 100]]);

		expect(tower()).toBe(24 / 32);
	});

	test("dragged back close to where it starts, the tower has no place of its own again", () => {
		const { drag, tower } = setUp();
		drag([START, [230, 100], [250, 100]]);
		expect(tower()).not.toBeNull();

		drag([
			[250, 100],
			[230, 100],
			[START[0] + 5, 100],
		]);

		expect(tower()).toBeNull();
	});

	test("pushed past a checkpoint, the tower clears it, and coming back leaves it cleared", () => {
		const { drag, editor } = setUp();
		const cleared = () => {
			const { objective } = editor.getDocument();
			return objective.mode === "TC" ? objective.clearedCheckpoints : null;
		};

		drag([START, [240, 100], [CHECKPOINT_OF_TEAM_A[0] - 4, 100]]);
		expect(cleared()).toEqual([]);

		drag([CHECKPOINT_OF_TEAM_A, [300, 100], [320, 100]]);
		expect(cleared()).toEqual(["0-0"]);

		drag([
			[320, 100],
			[250, 100],
			[150, 100],
		]);
		expect(cleared()).toEqual(["0-0"]);

		drag([
			[150, 100],
			[100, 100],
			[60, 100],
		]);
		expect(cleared()).toEqual(["0-0", "1-0"]);
		editor.undo();
		expect(cleared()).toEqual(["0-0"]);
	});

	test("a whole drag is one undo step", () => {
		const { drag, tower, editor } = setUp();

		drag([START, [220, 100], [240, 100], [260, 100]]);
		expect(tower()).not.toBeNull();
		editor.undo();

		expect(tower()).toBeNull();
		expect(editor.canUndo()).toBe(false);
	});

	test("the tower stays put while it can't be grabbed", () => {
		const { drag, tower, editor } = setUp({ canGrab: false });

		drag([START, [230, 100], [260, 100]]);

		expect(tower()).toBeNull();
		expect(editor.canUndo()).toBe(false);
	});

	test.each([
		{ why: "team A's", point: CHECKPOINT_OF_TEAM_A, id: "0-0" },
		{ why: "team B's", point: [120, 100], id: "1-0" },
		{ why: "one a few pixels off", point: [288, 108], id: "0-0" },
		{ why: "none on the bare track", point: [240, 100], id: null },
	] as const)("finds the checkpoint at a point: $why", ({ point, id }) => {
		const { layer } = setUp();

		expect(layer.checkpointAt([...point])).toBe(id);
	});

	test("has no checkpoints while hidden", () => {
		const { layer } = setUp();

		layer.setShown(false);

		expect(layer.checkpointAt(CHECKPOINT_OF_TEAM_A)).toBeNull();
	});

	test("has no checkpoints outside Tower Control", () => {
		const { layer } = setUp({ mode: "RM" });

		expect(layer.checkpointAt(CHECKPOINT_OF_TEAM_A)).toBeNull();
	});

	test("has no checkpoints for a map without a track", () => {
		const { layer } = setUp();

		layer.setTrack(null, null);

		expect(layer.checkpointAt(CHECKPOINT_OF_TEAM_A)).toBeNull();
	});
});
