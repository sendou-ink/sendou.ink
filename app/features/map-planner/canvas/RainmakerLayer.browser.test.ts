import { afterEach, describe, expect, test, vi } from "vitest";
import type { Projection } from "../core/MapProjection";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanMap from "../core/PlanMap";
import { planOf } from "../tests/fixtures";
import * as BoardView from "./BoardView";
import * as Konva from "./Konva";
import * as RainmakerLayer from "./RainmakerLayer";

/** Straight from above, ten map pixels a world unit. */
const PROJECTION: Projection = {
	scale: 10,
	yaw: 0,
	tilt: 0,
	origin: [0, 0],
};
const BOUNDS = PlanMap.boundsOf("0-RM");
/** Where the Rainmaker starts: the middle of the map. */
const START: PlanDocument.Point = [
	Math.round(BOUNDS.x + BOUNDS.width / 2),
	Math.round(BOUNDS.y + BOUNDS.height / 2),
];
const at = (dx: number, dy: number): PlanDocument.Point => [
	START[0] + dx,
	START[1] + dy,
];

let cleanup: (() => void) | null = null;

/** How long a tab switch glides, see `BoardView`. */
const MOVE_MS = 360;

const boardWith = (
	rainmaker: PlanDocument.RainmakerState,
): PlanDocument.PlanDocument => {
	const board = PlanDocument.empty({ stageId: 0, mode: "RM" });
	board.slots[0] = { ...PlanDocument.newPlayer(0), position: at(200, 100) };
	board.objective = { mode: "RM", clearedCheckpoints: [], rainmaker };
	return board;
};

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
	objective = PlanDocument.emptyObjective("RM"),
	counts = null,
	tabs,
}: {
	objective?: PlanDocument.PlanObjective;
	counts?: [number, number] | null;
	/** Boards of a plan whose tab switches glide, in place of one board of `objective`. */
	tabs?: PlanDocument.PlanDocument[];
} = {}) {
	const container = window.document.createElement("div");
	Object.assign(container.style, { position: "fixed", left: "0", top: "0" });
	window.document.body.append(container);
	const stage = new Konva.Stage({
		container,
		width: PlanDocument.MAP_SIZE.width,
		height: PlanDocument.MAP_SIZE.height,
	});
	const parent = new Konva.Layer();
	stage.add(parent);

	const editor = PlanEditor.create(
		tabs
			? planOf(...tabs)
			: {
					...PlanDocument.empty({ stageId: 0, mode: objective.mode }),
					objective,
				},
	);
	const view = BoardView.create({ editor, isAnimated: () => Boolean(tabs) });
	const layer = RainmakerLayer.create({
		parent,
		editor,
		view,
		canGrab: () => true,
		countsAt: () => counts,
	});
	layer.setStart([START[0] / 10, 0, START[1] / 10], PROJECTION);
	cleanup = () => {
		layer.destroy();
		view.destroy();
		stage.destroy();
		container.remove();
	};

	/** Presses the mouse at the first point of the stage, moves it through the others and lets go at the last. */
	const drag = (points: PlanDocument.Point[]) => {
		const rect = container.getBoundingClientRect();
		const init = ([x, y]: PlanDocument.Point, buttons = 1) => ({
			bubbles: true,
			cancelable: true,
			button: 0,
			buttons,
			clientX: rect.left + x,
			clientY: rect.top + y,
		});
		parent.draw();
		container
			.querySelector(".konvajs-content")!
			.dispatchEvent(new MouseEvent("mousedown", init(points[0])));
		for (const point of points.slice(1)) {
			window.dispatchEvent(new MouseEvent("mousemove", init(point)));
		}
		window.dispatchEvent(new MouseEvent("mouseup", init(points.at(-1)!, 0)));
	};
	const rainmaker = () => {
		const current = editor.getDocument().objective;
		return current.mode === "RM" ? current.rainmaker : undefined;
	};
	/** The text of the count written over the Rainmaker, `null` when none shows. */
	const shownCount = () => {
		const text = parent.findOne<Konva.Text>("Text")!;
		return text.isVisible() ? text.text() : null;
	};

	return { layer, editor, parent, drag, rainmaker, shownCount };
}

describe("RainmakerLayer.create", () => {
	test("a drag drops the Rainmaker where the pointer lets go, one undo step", () => {
		const { drag, rainmaker, editor } = setUp();

		drag([START, at(40, 10), at(120, -60)]);

		expect(rainmaker()).toEqual({ position: at(120, -60) });
		editor.undo();
		expect(rainmaker()).toBeNull();
		expect(editor.canUndo()).toBe(false);
	});

	test("dragged back close to where it starts, the Rainmaker is on its pedestal again", () => {
		const { drag, rainmaker } = setUp();
		drag([START, at(40, 10), at(120, -60)]);

		drag([at(120, -60), at(60, -30), at(5, -4)]);

		expect(rainmaker()).toBeNull();
	});

	test("a Rainmaker a player carries is left to their token", () => {
		const { editor, parent } = setUp();
		editor.apply([
			{
				type: "setPlayer",
				slot: 0,
				player: { ...PlanDocument.newPlayer(0), position: at(200, 100) },
			},
			{
				type: "updateObjective",
				patch: { mode: "RM", rainmaker: { carrier: 0 } },
			},
		]);

		expect(parent.findOne("Group")!.isVisible()).toBe(false);
	});

	test.each([
		{ why: "team A ahead", counts: [42, 100], count: "42" },
		{ why: "team B ahead", counts: [100, 17], count: "17" },
		{ why: "nobody ahead", counts: [100, 100], count: null },
		{ why: "the count not known", counts: null, count: null },
	] as const)(
		"shows the count of the team ahead: $why",
		({ counts, count }) => {
			const { shownCount } = setUp({
				counts: counts ? [...counts] : null,
			});

			expect(shownCount()).toBe(count);
		},
	);

	test("in a tab switch the Rainmaker glides from its place on the tab left", () => {
		const frames = fakeFrames();
		const { editor, parent } = setUp({
			tabs: [boardWith(null), boardWith({ position: at(120, -60) })],
		});
		const piece = parent.findOne("Group")!;

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + MOVE_MS / 2);
		expect([piece.x(), piece.y()]).toEqual(at(60, -30));
		expect(piece.opacity()).toBe(1);

		frames.at(1000 + MOVE_MS);
		expect([piece.x(), piece.y()]).toEqual(at(120, -60));
	});

	test("in a tab switch a Rainmaker only the tab shown has on the map fades in", () => {
		const frames = fakeFrames();
		const { editor, parent } = setUp({
			tabs: [boardWith({ carrier: 0 }), boardWith({ position: at(120, -60) })],
		});
		const piece = parent.findOne("Group")!;
		expect(piece.isVisible()).toBe(false);

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + MOVE_MS / 2);
		expect(piece.isVisible()).toBe(true);
		expect([piece.x(), piece.y()]).toEqual(at(120, -60));
		expect(piece.opacity()).toBe(0.5);

		frames.at(1000 + MOVE_MS);
		expect(piece.opacity()).toBe(1);
	});

	test("is not there outside Rainmaker, while hidden or on a map without a start", () => {
		const outside = setUp({ objective: PlanDocument.emptyObjective("TC") });
		expect(outside.parent.findOne("Group")!.isVisible()).toBe(false);
		cleanup?.();

		const { layer, parent } = setUp();
		const piece = parent.findOne("Group")!;
		expect(piece.isVisible()).toBe(true);
		layer.setShown(false);
		expect(piece.isVisible()).toBe(false);
		layer.setShown(true);
		layer.setStart(null, null);
		expect(piece.isVisible()).toBe(false);
	});
});
