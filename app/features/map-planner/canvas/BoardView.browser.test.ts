import { afterEach, describe, expect, test, vi } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import { planOf } from "../tests/fixtures";
import * as BoardView from "./BoardView";

const MAP = { stageId: 0, mode: "SZ" } as const;

/** A board with a player in slot 0 at `position`, if given, and one in slot 4 that never moves. */
function board(
	position: PlanDocument.Point | null,
	map: Parameters<typeof PlanDocument.empty>[0] = MAP,
) {
	const document = PlanDocument.empty(map);
	document.slots[0] = position
		? { ...PlanDocument.newPlayer(40), position }
		: null;
	document.slots[4] = { ...PlanDocument.newPlayer(50), position: [900, 500] };
	return document;
}

/** The tokens glide this long and their new state then takes this long to land, see `MOVE_MS` and `STATE_MS`. */
const SWITCH_MS = 360;
const STATE_MS = 260;

let createdView: BoardView.BoardView | null = null;

afterEach(() => {
	createdView?.destroy();
	createdView = null;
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

function setUp(
	second: PlanDocument.PlanDocument,
	{ isAnimated = true }: { isAnimated?: boolean } = {},
) {
	const frames = fakeFrames();
	const editor = PlanEditor.create(planOf(board([100, 100]), second));
	const view = BoardView.create({ editor, isAnimated: () => isAnimated });
	createdView = view;
	/** Of every change the view told of, whether it was a frame of a tab switch. */
	const tabSwitchFrames: boolean[] = [];
	view.subscribe((change) => tabSwitchFrames.push(change.isTabSwitchFrame));

	return { editor, view, tabSwitchFrames, frames };
}

describe("BoardView.create", () => {
	test("glides a token from its place on the tab left to its place on the tab shown", () => {
		const { editor, view, frames } = setUp(board([500, 300]));

		editor.setActiveTab("tab00002");

		expect(view.getDocument().slots[0]?.position).toEqual([100, 100]);
		expect(view.leaving()).toEqual({
			document: editor.getPlan().tabs[0].board,
			progress: 0,
		});

		frames.at(1000);
		frames.at(1000 + SWITCH_MS / 2);

		expect(view.getDocument().slots[0]?.position).toEqual([300, 200]);
		expect(view.leaving()?.progress).toBe(0.5);

		frames.at(1000 + SWITCH_MS);

		expect(view.leaving()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
	});

	test("starts slow and ends slow", () => {
		const { editor, view, frames } = setUp(board([500, 300]));
		editor.setActiveTab("tab00002");
		frames.at(1000);

		frames.at(1000 + SWITCH_MS / 4);
		const early = view.leaving()!.progress;
		frames.at(1000 + (SWITCH_MS * 3) / 4);
		const late = view.leaving()!.progress;

		expect(early).toBeLessThan(0.25);
		expect(late).toBeGreaterThan(0.75);
	});

	test("marks every frame of the switch, the last one included, and no change after it", () => {
		const { editor, tabSwitchFrames, frames } = setUp(board([500, 300]));

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + SWITCH_MS / 2);
		frames.at(1000 + SWITCH_MS);
		editor.apply({ type: "setInk", cells: [[10, 1]] });

		expect(tabSwitchFrames).toEqual([true, true, true, true, false]);
	});

	test("leaves a token only one of the tabs has where it is, for the layers to fade", () => {
		const { editor, view } = setUp(board(null));

		editor.setActiveTab("tab00002");

		expect(view.getDocument().slots[0]).toBeNull();
		expect(view.leaving()?.document.slots[0]?.position).toEqual([100, 100]);
		expect(view.getDocument().slots[4]?.position).toEqual([900, 500]);
	});

	test.each([
		{
			why: "a tab on another map",
			second: board([500, 300], { stageId: 3, mode: "SZ" }),
			isAnimated: true,
		},
		{
			why: "a tab on another mode of the map",
			second: board([500, 300], { stageId: 0, mode: "TC" }),
			isAnimated: true,
		},
		{
			why: "a user who wants no motion",
			second: board([500, 300]),
			isAnimated: false,
		},
	])("shows the tab at once for $why", ({ second, isAnimated }) => {
		const { editor, view, tabSwitchFrames } = setUp(second, { isAnimated });

		editor.setActiveTab("tab00002");

		expect(view.leaving()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
		expect(tabSwitchFrames).toEqual([false]);
	});

	test("settle ends the switch at once", () => {
		const { editor, view } = setUp(board([500, 300]));
		editor.setActiveTab("tab00002");

		view.settle();

		expect(view.leaving()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
	});

	test("an edit during the switch ends it", () => {
		const { editor, view, tabSwitchFrames } = setUp(board([500, 300]));
		editor.setActiveTab("tab00002");

		editor.apply({ type: "setInk", cells: [[10, 1]] });

		expect(view.leaving()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
		expect(tabSwitchFrames.at(-1)).toBe(true);
	});

	test("a switch during a switch goes on from where the tokens are", () => {
		const { editor, view, frames } = setUp(board([500, 300]));
		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + SWITCH_MS / 2);

		editor.setActiveTab("tab00001");

		expect(view.getDocument().slots[0]?.position).toEqual([300, 200]);

		frames.at(2000);
		frames.at(2000 + SWITCH_MS);

		expect(view.getDocument().slots[0]?.position).toEqual([100, 100]);
	});

	test("moves the tokens in the state of the tab left, then lands their new state on them in place", () => {
		const second = board([500, 300]);
		second.slots[0] = { ...second.slots[0]!, status: "dead" };
		const { editor, view, frames } = setUp(second);

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + SWITCH_MS / 2);

		expect(view.getDocument().slots[0]).toMatchObject({
			status: "normal",
			position: [300, 200],
		});
		expect(view.landing()).toBeNull();

		frames.at(1000 + SWITCH_MS);

		expect(view.leaving()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
		expect(view.landing()).toEqual({
			document: editor.getPlan().tabs[0].board,
			progress: 0,
		});

		frames.at(1000 + SWITCH_MS + STATE_MS / 2);

		expect(view.landing()?.progress).toBe(0.5);

		frames.at(1000 + SWITCH_MS + STATE_MS);

		expect(view.landing()).toBeNull();
		expect(view.getDocument()).toBe(editor.getDocument());
	});

	test.each([
		{ why: "another status", change: { status: "jumping" } as const },
		{ why: "the special", change: { specialActive: true } },
		{ why: "another weapon", change: { weaponId: 50 } as const },
	])("lands $why right away when nothing moves", ({ change }) => {
		const second = board([100, 100]);
		second.slots[0] = { ...second.slots[0]!, ...change };
		const { editor, view, frames } = setUp(second);

		editor.setActiveTab("tab00002");

		expect(view.leaving()).toBeNull();
		expect(view.landing()?.progress).toBe(0);
		expect(view.getDocument()).toBe(editor.getDocument());

		frames.at(1000);
		frames.at(1000 + STATE_MS);

		expect(view.landing()).toBeNull();
	});

	test("lands nothing on a token only the tab shown has on the map", () => {
		const first = board([100, 100]);
		first.slots[4] = { ...first.slots[4]!, hidden: true };
		const second = board([100, 100]);
		second.slots[4] = { ...second.slots[4]!, status: "dead" };
		const frames = fakeFrames();
		const editor = PlanEditor.create(planOf(first, second));
		const view = BoardView.create({ editor, isAnimated: () => true });
		createdView = view;

		editor.setActiveTab("tab00002");
		frames.at(1000);
		frames.at(1000 + SWITCH_MS);

		expect(view.leaving()).toBeNull();
		expect(view.landing()).toBeNull();
	});

	test("lets the ink crawl from the tab left's to the tab shown's", () => {
		const second = board([100, 100]);
		second.ink = second.ink.map((_, index) => (index < 2000 ? 1 : 0));
		const { editor, view, frames } = setUp(second);
		const inked = () =>
			view.getDocument().ink.filter((cell) => cell === 1).length;

		editor.setActiveTab("tab00002");

		expect(inked()).toBe(0);

		frames.at(1000);
		frames.at(1000 + SWITCH_MS / 2);

		expect(inked()).toBeGreaterThan(0);
		expect(inked()).toBeLessThan(2000);

		frames.at(1000 + SWITCH_MS);

		expect(view.getDocument().ink).toBe(second.ink);
	});

	test("glides to a tab brought back by undo", () => {
		const { editor, view } = setUp(board([500, 300]));
		editor.apply({
			type: "updatePlayer",
			slot: 0,
			patch: { position: [200, 200] },
		});
		editor.setActiveTab("tab00002");
		view.settle();

		editor.undo();

		expect(view.leaving()).not.toBeNull();
		expect(view.getDocument().slots[0]?.position).toEqual([500, 300]);
	});
});
