import { afterEach, describe, expect, test, vi } from "vitest";
import type { Projection } from "../core/MapProjection";
import type { MapTowerData } from "../core/MapTower";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import { planOf } from "../tests/fixtures";
import * as BoardView from "./BoardView";
import * as Konva from "./Konva";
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
const CHECKPOINT_OF_TEAM_B: PlanDocument.Point = [120, 100];
/** How long a tab switch glides, see `BoardView`. */
const MOVE_MS = 360;

const boardWith = (
	objective: Partial<Extract<PlanDocument.PlanObjective, { mode: "TC" }>>,
): PlanDocument.PlanDocument => ({
	...PlanDocument.empty({ stageId: 0, mode: "TC" }),
	objective: {
		mode: "TC",
		clearedCheckpoints: [],
		tower: null,
		riders: [],
		...objective,
	},
});

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
	vi.restoreAllMocks();
});

/** Animation frames run by the test: `at` runs the frame requested, if any, at a time in milliseconds. */
function fakeFrames() {
	let requested: FrameRequestCallback | null = null;
	vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
		requested = callback;
		return 1;
	});
	vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {
		requested = null;
	});

	return {
		at: (time: number) => {
			const callback = requested;
			requested = null;
			callback?.(time);
		},
	};
}

function setUp({
	mode = "TC",
	canGrab = true,
	tabs,
	board,
}: {
	mode?: PlanDocument.PlanDocument["objective"]["mode"];
	canGrab?: boolean;
	/** Boards of a plan whose tab switches glide, in place of one empty board. */
	tabs?: PlanDocument.PlanDocument[];
	/** The board shown, in place of an empty one. */
	board?: PlanDocument.PlanDocument;
} = {}) {
	const container = window.document.createElement("div");
	Object.assign(container.style, { position: "fixed", left: "0", top: "0" });
	window.document.body.append(container);
	const stage = new Konva.Stage({ container, width: 400, height: 200 });
	const parent = new Konva.Layer();
	stage.add(parent);

	const editor = PlanEditor.create(
		tabs
			? planOf(...tabs)
			: (board ?? PlanDocument.empty({ stageId: 0, mode })),
	);
	const view = BoardView.create({ editor, isAnimated: () => Boolean(tabs) });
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

	const pixelAt = ([x, y]: PlanDocument.Point) => {
		parent.draw();
		const canvas = container.querySelector("canvas")!;
		const scale = canvas.width / stage.width();
		const [red, green, blue] = canvas
			.getContext("2d")!
			.getImageData(x * scale, y * scale, 1, 1).data;
		return [red, green, blue];
	};
	const towerX = () => parent.findOne("Group")!.x();

	return { layer, editor, drag, tower, pixelAt, towerX };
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

	test("a drag takes the players on the tower along by as far as it moved, in the same undo step", () => {
		const board = boardWith({ riders: [0] });
		board.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 300] };
		board.slots[4] = { ...PlanDocument.newPlayer(40), position: [700, 300] };
		const { drag, editor } = setUp({ board });
		const positions = () =>
			editor.getDocument().slots.map((player) => player?.position);

		drag([START, [220, 100], [240, 100]]);

		expect(positions()[0]).toEqual([640, 300]);
		expect(positions()[4]).toEqual([700, 300]);
		editor.undo();
		expect(positions()[0]).toEqual([600, 300]);
	});

	test("the tower stays put while it can't be grabbed", () => {
		const { drag, tower, editor } = setUp({ canGrab: false });

		drag([START, [230, 100], [260, 100]]);

		expect(tower()).toBeNull();
		expect(editor.canUndo()).toBe(false);
	});

	test("in a tab switch the tower glides along its track to its place on the tab shown", () => {
		const frames = fakeFrames();
		const { editor, towerX } = setUp({
			tabs: [boardWith({}), boardWith({ tower: 24 / 32 })],
		});
		expect(towerX()).toBe(START[0]);

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + MOVE_MS / 2);
		expect(towerX()).toBeCloseTo((START[0] + CHECKPOINT_OF_TEAM_A[0]) / 2, 3);

		frames.at(1000 + MOVE_MS);
		expect(towerX()).toBeCloseTo(CHECKPOINT_OF_TEAM_A[0], 3);
	});

	test("in a tab switch a checkpoint cleared on the tab shown only fades from one look to the other", () => {
		const frames = fakeFrames();
		const { editor, pixelAt } = setUp({
			tabs: [boardWith({}), boardWith({ clearedCheckpoints: ["1-0"] })],
		});
		const start = pixelAt(CHECKPOINT_OF_TEAM_B);

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + MOVE_MS / 2);
		const halfway = pixelAt(CHECKPOINT_OF_TEAM_B);
		frames.at(1000 + MOVE_MS);
		const end = pixelAt(CHECKPOINT_OF_TEAM_B);

		expect(end).not.toEqual(start);
		for (const channel of [0, 1, 2]) {
			const [low, high] = [start[channel], end[channel]].sort((a, b) => a - b);
			expect(halfway[channel]).toBeGreaterThanOrEqual(low);
			expect(halfway[channel]).toBeLessThanOrEqual(high);
		}
		expect(halfway).not.toEqual(start);
		expect(halfway).not.toEqual(end);
	});

	test.each([
		{ why: "team A's", point: CHECKPOINT_OF_TEAM_A, id: "0-0" },
		{ why: "team B's", point: CHECKPOINT_OF_TEAM_B, id: "1-0" },
		{ why: "one a few pixels off", point: [288, 108], id: "0-0" },
		{ why: "none on the bare track", point: [240, 100], id: null },
	] as const)("finds the checkpoint at a point: $why", ({ point, id }) => {
		const { layer } = setUp();

		expect(layer.checkpointAt([...point])).toBe(id);
	});

	test.each([
		{ why: "a few pixels off its middle", point: [205, 100], isOn: true },
		{ why: "beside it", point: [240, 100], isOn: false },
	] as const)(
		"a token dropped $why is on the tower: $isOn",
		({ point, isOn }) => {
			const { layer } = setUp();

			expect(layer.isOnTower([...point])).toBe(isOn);
		},
	);

	test("tells where the tower stands, nowhere outside Tower Control", () => {
		expect(setUp().layer.towerPoint()).toEqual(START);
		cleanup?.();
		expect(setUp({ mode: "RM" }).layer.towerPoint()).toBeNull();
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
