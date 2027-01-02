import { afterEach, describe, expect, test, vi } from "vitest";
import { userEvent } from "vitest/browser";
import * as MapMarks from "../core/MapMarks";
import * as MapProjection from "../core/MapProjection";
import * as MapTower from "../core/MapTower";
import * as PlanCommands from "../core/PlanCommands";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanMap from "../core/PlanMap";
import * as PlanReach from "../core/PlanReach";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTools from "../core/PlanTools";
import { planOf } from "../tests/fixtures";
import * as PlanCanvas from "./PlanCanvas";

/**
 * Maps without a cutout fill the render, which the tests' map coordinates rely on. Two maps have
 * a cutout: one of the view's shape, and a narrow one, fitted at the scale of a full render, with
 * margins left and right of it.
 */
vi.mock("../map-cutouts.json", () => ({
	default: { "5-SZ": [480, 270, 960, 540], "6-SZ": [720, 0, 480, 1080] },
}));
const CUTOUT_STAGE_ID = 5;
const NARROW_CUTOUT_STAGE_ID = 6;

/** A map without a cutout shows its MINI render, which the tests don't fetch. */
vi.mock("~/utils/urls", async (importOriginal) => ({
	...(await importOriginal<typeof import("~/utils/urls")>()),
	stageMinimapImageUrlWithEnding: () =>
		"data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==",
}));

const CALLOUTS = [
	{ text: "MID", at: [300, 900] },
	{ text: "SPONGE", at: [400, 300], modes: ["TC"] },
] as const;
vi.mock("../core/PlanCallouts", async (importOriginal) => ({
	...(await importOriginal<typeof import("../core/PlanCallouts")>()),
	load: async () => CALLOUTS,
}));

/** A fifth of the map's size (to fit the test page), so the fitted map is drawn at a fifth from the container's top left. */
const MAP_TO_CONTAINER = 5;
const CONTAINER_SIZE = {
	width: PlanDocument.MAP_SIZE.width / MAP_TO_CONTAINER,
	height: PlanDocument.MAP_SIZE.height / MAP_TO_CONTAINER,
};

const RECTANGLE: PlanDocument.PlanDrawing = {
	id: "rect",
	type: "rectangle",
	color: "#ffffff",
	size: "M",
	from: [200, 200],
	to: [400, 300],
};
const LINE: PlanDocument.PlanDrawing = {
	id: "line",
	type: "line",
	color: "#ff4d4d",
	size: "M",
	from: [1000, 600],
	to: [1400, 600],
};

const LABEL: PlanDocument.PlanDrawing = {
	id: "label",
	type: "text",
	color: "#ffffff",
	size: "M",
	position: [400, 300],
	text: "push",
};

/** How far outside a selected drawing its resize handles sit, in screen pixels. */
const HANDLE_OFFSET = 6;

let cleanup: (() => void) | null = null;
/** Settles once the map of the canvas set up last is on its board. */
let mapLoaded: () => Promise<void> = async () => {};

afterEach(() => {
	cleanup?.();
	cleanup = null;
	vi.restoreAllMocks();
});

function setUp(
	plan: PlanDocument.Plan | PlanDocument.PlanDocument = PlanDocument.empty({
		stageId: null,
		mode: "SZ",
	}),
) {
	const container = document.createElement("div");
	Object.assign(container.style, {
		position: "relative",
		width: `${CONTAINER_SIZE.width}px`,
		height: `${CONTAINER_SIZE.height}px`,
	});
	document.body.append(container);

	const editor = PlanEditor.create(plan);
	const selection = PlanSelection.create();
	const tools = PlanTools.create();
	const onContextMenu = vi.fn();
	const canvas = PlanCanvas.create({
		container,
		editor,
		selection,
		tools,
		onContextMenu,
	});
	cleanup = () => {
		canvas.destroy();
		container.remove();
	};
	mapLoaded = () => canvas.whenMapLoaded();

	const fire = (
		type: string,
		[mapX, mapY]: PlanDocument.Point,
		init: PointerEventInit = {},
	) => {
		const rect = container.getBoundingClientRect();
		konvaContent(container).dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				cancelable: true,
				pointerId: 1,
				pointerType: "mouse",
				isPrimary: true,
				clientX: rect.left + mapX / MAP_TO_CONTAINER,
				clientY: rect.top + mapY / MAP_TO_CONTAINER,
				button: type === "pointermove" ? -1 : 0,
				buttons: type === "pointerup" ? 0 : 1,
				...init,
			}),
		);
	};

	const drag = async (
		points: PlanDocument.Point[],
		init: PointerEventInit = {},
	) => {
		await nextFrame();
		fire("pointerdown", points[0], init);
		for (const point of points.slice(1)) fire("pointermove", point, init);
		fire("pointerup", points.at(-1)!, init);
		await nextFrame();
	};

	const rightClick = async ([mapX, mapY]: PlanDocument.Point) => {
		await nextFrame();
		const rect = container.getBoundingClientRect();
		konvaContent(container).dispatchEvent(
			new MouseEvent("contextmenu", {
				bubbles: true,
				cancelable: true,
				button: 2,
				clientX: rect.left + mapX / MAP_TO_CONTAINER,
				clientY: rect.top + mapY / MAP_TO_CONTAINER,
			}),
		);
	};

	/**
	 * Drags a resize handle from a point of the container by screen pixels. Konva's handles follow
	 * mouse events on the window, so these are sent along with the pointer events.
	 */
	const dragHandle = async (
		[startX, startY]: PlanDocument.Point,
		[deltaX, deltaY]: PlanDocument.Point,
	) => {
		await nextFrame();
		const rect = container.getBoundingClientRect();
		const at = (x: number, y: number) => ({
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "mouse",
			isPrimary: true,
			button: 0,
			buttons: 1,
			clientX: rect.left + x,
			clientY: rect.top + y,
		});
		konvaContent(container).dispatchEvent(
			new PointerEvent("pointerdown", at(startX, startY)),
		);
		konvaContent(container).dispatchEvent(
			new MouseEvent("mousedown", at(startX, startY)),
		);
		for (const step of [0.5, 1]) {
			const point = at(startX + deltaX * step, startY + deltaY * step);
			window.dispatchEvent(new PointerEvent("pointermove", point));
			window.dispatchEvent(new MouseEvent("mousemove", point));
		}
		const end = { ...at(startX + deltaX, startY + deltaY), buttons: 0 };
		window.dispatchEvent(new PointerEvent("pointerup", end));
		window.dispatchEvent(new MouseEvent("mouseup", end));
		await nextFrame();
	};

	return {
		canvas,
		container,
		editor,
		selection,
		tools,
		fire,
		drag,
		rightClick,
		dragHandle,
		onContextMenu,
	};
}

describe("PlanCanvas drawing tools", () => {
	test("the rectangle tool spans a rectangle in map coordinates, one undo step", async () => {
		const { editor, tools, drag } = setUp();
		tools.set({ tool: "rectangle", color: "#ff4d4d", size: "L" });

		await drag([
			[100, 100],
			[300, 200],
			[500, 300],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{
				type: "rectangle",
				color: "#ff4d4d",
				size: "L",
				from: [100, 100],
				to: [500, 300],
			},
		]);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([]);
	});

	test("a click with a shape tool draws nothing", async () => {
		const { editor, tools, drag } = setUp();
		tools.set({ tool: "arrow" });

		await drag([[100, 100]]);

		expect(editor.getDocument().drawings).toEqual([]);
	});

	test("the pen draws a stroke through the pointer's points", async () => {
		const { editor, tools, drag } = setUp();
		tools.set({ tool: "pen" });

		await drag([
			[100, 100],
			[140, 120],
			[200, 180],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{
				type: "stroke",
				points: [
					[100, 100],
					[140, 120],
					[200, 180],
				],
			},
		]);
	});

	test("the pen draws over a token without moving or selecting it", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		const { editor, selection, tools, drag } = setUp(plan);
		tools.set({ tool: "pen" });

		await drag([
			[600, 600],
			[700, 600],
		]);

		expect(editor.getDocument().slots[0]?.position).toEqual([600, 600]);
		expect(selection.get()).toBeNull();
		expect(editor.getDocument().drawings).toHaveLength(1);
	});

	test("another tool than select takes the selected player out of the selection", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		const { selection, tools } = setUp(plan);
		selection.set({ type: "player", slot: 0 });

		tools.set({ tool: "pen" });

		expect(selection.get()).toBeNull();
	});

	test("selecting a player takes the select tool", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		const { selection, tools } = setUp(plan);
		tools.set({ tool: "pen" });

		selection.set({ type: "player", slot: 0 });

		expect(tools.get().tool).toBe("select");
	});

	test("a right click on a token with the pen opens its menu without selecting it", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		const { selection, tools, rightClick, onContextMenu } = setUp(plan);
		tools.set({ tool: "pen" });

		await rightClick([600, 600]);

		expect(onContextMenu).toHaveBeenCalledWith(
			{ type: "player", slot: 0 },
			expect.any(Array),
		);
		expect(selection.get()).toBeNull();
		expect(tools.get().tool).toBe("pen");
	});

	test("the eraser removes every drawing it passes over, one undo step", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { editor, tools, drag } = setUp(plan);
		tools.set({ tool: "eraser" });

		await drag([
			[300, 150],
			[300, 400],
			[1200, 500],
			[1200, 700],
		]);

		expect(editor.getDocument().drawings).toEqual([]);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([RECTANGLE, LINE]);
	});

	test("the text tool types a label where it is clicked", async () => {
		const { container, editor, tools, drag } = setUp();
		tools.set({ tool: "text", color: "#3ddc84" });

		await drag([[400, 300]]);
		const field = container.querySelector<HTMLTextAreaElement>(
			"[data-testid='plan-text-field']",
		);
		expect(field).not.toBeNull();
		await vi.waitFor(() => expect(document.activeElement).toBe(field));
		await userEvent.keyboard("push{Enter}");

		expect(editor.getDocument().drawings).toMatchObject([
			{ type: "text", text: "push", color: "#3ddc84", position: [400, 300] },
		]);
		expect(container.querySelector("textarea")).toBeNull();
	});
});

describe("PlanCanvas ink", () => {
	const INSIDE_MAP: PlanDocument.Point = [960, 540];
	const OUTSIDE_MAP: PlanDocument.Point = [100, 540];
	const inkAt = (plan: PlanDocument.PlanDocument, [x, y]: PlanDocument.Point) =>
		plan.ink[
			Math.floor(y / PlanDocument.INK_CELL_SIZE) *
				PlanDocument.INK_GRID.columns +
				Math.floor(x / PlanDocument.INK_CELL_SIZE)
		];

	test("the ink tool paints a stroke inside the map's outline, one undo step", async () => {
		const { editor, tools, drag } = setUp(
			PlanDocument.empty({ stageId: 0, mode: "SZ" }),
		);
		await mapLoaded();
		tools.set({ tool: "ink", ink: 2 });

		await drag([OUTSIDE_MAP, [500, 540], INSIDE_MAP]);

		expect(inkAt(editor.getDocument(), INSIDE_MAP)).toBe(2);
		expect(inkAt(editor.getDocument(), OUTSIDE_MAP)).toBe(0);
		editor.undo();
		expect(editor.getDocument().ink.every((cell) => cell === 0)).toBe(true);
	});

	test("the ink tool paints anywhere on a blank map", async () => {
		const { editor, tools, drag } = setUp();
		await mapLoaded();
		tools.set({ tool: "ink", ink: 2 });

		await drag([OUTSIDE_MAP, [500, 540], INSIDE_MAP]);

		expect(inkAt(editor.getDocument(), INSIDE_MAP)).toBe(2);
		expect(inkAt(editor.getDocument(), OUTSIDE_MAP)).toBe(2);
	});

	test("paints as wide as the brush size picked, also when changed mid-stroke", async () => {
		const { editor, tools, fire } = setUp();
		await mapLoaded();
		tools.set({ tool: "ink", ink: 1, inkSize: "S" });
		const besideStroke = ([x, y]: PlanDocument.Point): PlanDocument.Point => [
			x,
			y + 90,
		];
		const end: PlanDocument.Point = [1400, 540];
		await nextFrame();

		fire("pointerdown", INSIDE_MAP);
		tools.set({ inkSize: "L" });
		fire("pointermove", end);
		fire("pointerup", end);

		expect(inkAt(editor.getDocument(), besideStroke(end))).toBe(1);

		editor.undo();
		tools.set({ inkSize: "S" });
		fire("pointerdown", INSIDE_MAP);
		fire("pointerup", INSIDE_MAP);

		expect(inkAt(editor.getDocument(), INSIDE_MAP)).toBe(1);
		expect(inkAt(editor.getDocument(), besideStroke(INSIDE_MAP))).toBe(0);
	});

	test("neutral ink erases", async () => {
		const { editor, tools, drag } = setUp();
		await mapLoaded();
		tools.set({ tool: "ink", ink: 1 });
		await drag([INSIDE_MAP, [1100, 540]]);

		tools.set({ ink: 0 });
		await drag([INSIDE_MAP, [1100, 540]]);

		expect(editor.getDocument().ink.every((cell) => cell === 0)).toBe(true);
	});

	test("a cancelled stroke is taken back, leaving no undo step", async () => {
		const { canvas, editor, tools, fire } = setUp();
		await mapLoaded();
		tools.set({ tool: "ink" });
		await nextFrame();

		fire("pointerdown", INSIDE_MAP);
		fire("pointermove", [1100, 540]);
		expect(inkAt(editor.getDocument(), INSIDE_MAP)).toBe(1);
		canvas.cancelGesture();

		expect(editor.getDocument().ink.every((cell) => cell === 0)).toBe(true);
		expect(editor.canUndo()).toBe(false);
	});

	test("is drawn in the team's colour, under the drawings, in the exported image", async () => {
		const { canvas, editor, tools, drag } = setUp({
			...PlanDocument.empty({ stageId: null, mode: "SZ" }),
			drawings: [{ ...LINE, from: [900, 540], to: [1020, 540] }],
		});
		await mapLoaded();
		tools.set({ tool: "ink", ink: 1 });
		await drag([INSIDE_MAP]);

		const pixels = await pixelsOf(await canvas.exportImage());
		const bounds = PlanMap.boundsOf("0-SZ");
		const inked = pixels.at([1020 - 20 - bounds.x, 560 - bounds.y]);
		const [red, green, blue] = PlanDocument.DEFAULT_TEAM_COLORS[0]
			.slice(1)
			.match(/../g)!
			.map((hex) => Number.parseInt(hex, 16));

		expect(inked[3]).toBeGreaterThan(0);
		for (const [channel, value] of [red, green, blue].entries()) {
			expect(inked[channel]).toBeCloseTo(value, -1);
		}
		expect(pixels.at([960 - bounds.x, 540 - bounds.y])).toEqual([
			255, 77, 77, 255,
		]);
		expect(editor.getDocument().ink.some((cell) => cell === 1)).toBe(true);
	});
});

describe("PlanCanvas objectives", () => {
	const setUpWithMap = async (mode: "TC" | "RM" | "CB") => {
		const context = setUp(PlanDocument.empty({ stageId: 0, mode }));
		await mapLoaded();
		const data = (await PlanMap.loadData(`0-${mode}`))!;
		const toRender = (point: MapProjection.WorldPoint) =>
			MapProjection.toRender(data.projection!, point);
		const objective = () => {
			const current = context.editor.getDocument().objective;
			return current.mode === "TC" || current.mode === "RM" ? current : null;
		};
		const whole = () => context.editor.getDocument().objective;

		return { ...context, data, toRender, objective, whole };
	};

	test("a click on a Tower Control checkpoint clears it, another brings it back", async () => {
		const { data, toRender, objective, drag } = await setUpWithMap("TC");
		const track = MapTower.trackOf(data.tower!);
		const checkpoint = track.checkpoints.find(({ id }) => id === "0-1")!;
		const at = toRender(MapTower.positionAt(track, checkpoint.fraction));

		await drag([at]);
		expect(objective()?.clearedCheckpoints).toEqual(["0-1"]);

		await drag([at]);
		expect(objective()?.clearedCheckpoints).toEqual([]);
	});

	test("a drag takes the tower from where it starts along its track, one undo step", async () => {
		const { data, toRender, objective, editor } = await setUpWithMap("TC");
		const track = MapTower.trackOf(data.tower!);
		const start = toRender(MapTower.positionAt(track, track.startFraction));
		const firstCheckpoint = track.checkpoints.find(({ id }) => id === "0-0")!;
		const to = toRender(MapTower.positionAt(track, firstCheckpoint.fraction));

		await dragWithMouse(start, to);

		expect(objective()).toMatchObject({ tower: firstCheckpoint.fraction });
		editor.undo();
		expect(objective()).toMatchObject({ tower: null });
		expect(editor.canUndo()).toBe(false);
	});

	test("a token dropped on the tower rides it, seated beside it, in the drag's undo step", async () => {
		const { data, toRender, objective, editor } = await setUpWithMap("TC");
		const track = MapTower.trackOf(data.tower!);
		const [towerX, towerY] = toRender(
			MapTower.positionAt(track, track.startFraction),
		);
		const from: PlanDocument.Point = [towerX - 200, towerY];
		editor.apply({
			type: "setPlayer",
			slot: 0,
			player: { ...PlanDocument.newPlayer(40), position: from },
		});

		await dragWithMouse(from, [towerX - 5, towerY]);

		expect(objective()).toMatchObject({ riders: [0] });
		const [x, y] = editor.getDocument().slots[0]!.position!;
		expect(Math.round(Math.hypot(x - towerX, y - towerY))).toBe(58);
		expect(x).toBeLessThan(towerX);
		editor.undo();
		expect(objective()).toMatchObject({ riders: [] });
		expect(editor.getDocument().slots[0]?.position).toEqual(from);
	});

	test("a token dropped beside the tower doesn't ride it", async () => {
		const { data, toRender, objective, editor } = await setUpWithMap("TC");
		const track = MapTower.trackOf(data.tower!);
		const [towerX, towerY] = toRender(
			MapTower.positionAt(track, track.startFraction),
		);
		const from: PlanDocument.Point = [towerX - 200, towerY];
		editor.apply({
			type: "setPlayer",
			slot: 0,
			player: { ...PlanDocument.newPlayer(40), position: from },
		});

		await dragWithMouse(from, [towerX - 100, towerY]);

		expect(objective()).toMatchObject({ riders: [] });
	});

	test("a click inside a Rainmaker checkpoint's ring clears it", async () => {
		const { data, toRender, objective, drag } = await setUpWithMap("RM");
		const marks = data.marks!;
		const ids = MapMarks.checkpointIds(marks);
		const index = ids.indexOf("1-0");
		const [x, y] = toRender(marks[index].at);

		await drag([[x + 12, y]]);

		expect(objective()?.clearedCheckpoints).toEqual(["1-0"]);
	});

	test("a skip to the stage's next phase keeps the map's marks until the next map has loaded", async () => {
		const { editor, fire } = setUp(
			PlanDocument.empty({ stageId: 7, mode: "RM" }),
		);
		await mapLoaded();
		const data = (await PlanMap.loadData("7-RM"))!;
		const index = MapMarks.checkpointIds(data.marks!).indexOf("1-0");
		const [x, y] = MapProjection.toRender(
			data.projection!,
			data.marks![index].at,
		);
		const click = () => {
			fire("pointerdown", [x + 12, y]);
			fire("pointerup", [x + 12, y]);
		};
		const cleared = () => {
			const { objective } = editor.getDocument();
			return objective.mode === "RM" ? objective.clearedCheckpoints : null;
		};

		// right after the skip, before anything of the next map can have loaded
		editor.apply(PlanCommands.switchPhase(editor.getDocument()));
		click();
		expect(cleared()).toEqual(["1-0"]);

		await mapLoaded();
		click();
		expect(editor.getDocument().variant).toBe("lowTide");
		expect(cleared()).toEqual([]);
	});

	test("a click beside the checkpoints, or with another tool in hand, clears nothing", async () => {
		const { data, toRender, objective, tools, drag } = await setUpWithMap("RM");
		const marks = data.marks!;
		const index = MapMarks.checkpointIds(marks).indexOf("1-0");
		const [x, y] = toRender(marks[index].at);

		await drag([[x + 120, y]]);
		tools.set({ tool: "ink" });
		await drag([[x + 12, y]]);

		expect(objective()?.clearedCheckpoints).toEqual([]);
	});

	test("a click on either of a team's Rainmaker checkpoints takes the clearing of both back", async () => {
		const { data, toRender, objective, editor, drag } =
			await setUpWithMap("RM");
		const marks = data.marks!;
		const ids = MapMarks.checkpointIds(marks);
		const ofTeam = marks.filter((_, index) => ids[index]?.startsWith("1-"));
		editor.apply(PlanCommands.toggleCheckpoint(editor.getDocument(), "1-0"));

		const [x, y] = toRender(ofTeam.at(-1)!.at);
		await drag([[x + 12, y]]);

		expect(objective()?.clearedCheckpoints).toEqual([]);
	});

	test("a drag drops the Rainmaker on the map, one undo step", async () => {
		const { data, toRender, whole, editor } = await setUpWithMap("RM");
		const start = toRender(data.rainmaker!.start);
		const to: PlanDocument.Point = [start[0] + 150, start[1] - 60];

		await dragWithMouse(start, to);

		expect(whole()).toMatchObject({
			rainmaker: { position: [Math.round(to[0]), Math.round(to[1])] },
		});
		editor.undo();
		expect(whole()).toMatchObject({ rainmaker: null });
		expect(editor.canUndo()).toBe(false);
	});

	test("a click inside a basket's ring opens it, a click on the other team's opens that one instead", async () => {
		const { data, whole, drag } = await setUpWithMap("CB");
		const baskets = data.marks!.filter((mark) => mark.kind === "basket");
		const ringOf = (team: PlanDocument.TeamIndex) =>
			MapMarks.reachOf(
				baskets.find((mark) => mark.team === team)!,
				data.projection!,
			).centre;

		await drag([ringOf(0)]);
		expect(whole()).toEqual({ mode: "CB", openBasket: 0 });

		await drag([ringOf(1)]);
		expect(whole()).toEqual({ mode: "CB", openBasket: 1 });

		await drag([ringOf(1)]);
		expect(whole()).toEqual({ mode: "CB", openBasket: null });
	});
});

describe("PlanCanvas special aim", () => {
	test("dragging the aim's handle aims the special within its reach, one undo step", async () => {
		// Splattershot: Trizooka
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = {
			...PlanDocument.newPlayer(40),
			position: [600, 500],
			specialActive: true,
			radiusShown: true,
		};
		const { editor } = setUp(plan);
		const handle = PlanReach.aimTargetOf(plan, 0)!;

		await dragWithMouse(handle, [600, 450]);

		// within a pixel of the container, Konva keeping where in the handle it was grabbed
		const [aimX, aimY] = editor.getDocument().slots[0]!.specialAim!;
		expect(Math.abs(aimX)).toBeLessThanOrEqual(MAP_TO_CONTAINER);
		expect(Math.abs(aimY + 50)).toBeLessThanOrEqual(MAP_TO_CONTAINER);
		editor.undo();
		expect(editor.getDocument().slots[0]?.specialAim).toBeUndefined();
		expect(editor.canUndo()).toBe(false);
	});
});

describe("PlanCanvas zones", () => {
	const IN_ZONE: PlanDocument.Point = [958, 548];
	const OUTSIDE_ZONE: PlanDocument.Point = [600, 540];
	const zonesOf = (plan: PlanDocument.PlanDocument) =>
		plan.objective.mode === "SZ" ? plan.objective.zones : null;
	/** Zones only show, and take clicks, on a stage's map, not a blank one. */
	const setUpWithMap = (
		plan: PlanDocument.Plan | PlanDocument.PlanDocument = PlanDocument.empty({
			stageId: 0,
			mode: "SZ",
		}),
	) => setUp(plan);

	test("is gone, and takes no clicks, once the map is made blank", async () => {
		const { canvas, editor, drag } = setUpWithMap();
		await mapLoaded();

		editor.apply(
			PlanCommands.switchMap(editor.getDocument(), { stageId: null }),
		);
		await mapLoaded();
		await drag([IN_ZONE]);
		const pixels = await pixelsOf(await canvas.exportImage());

		expect(zonesOf(editor.getDocument())).toEqual({});
		expect(pixels.at(IN_ZONE)[3]).toBe(0);
	});

	test("is not there on a blank map", async () => {
		const { canvas, editor, drag, rightClick, onContextMenu } = setUp();
		await mapLoaded();

		await drag([IN_ZONE]);
		await rightClick(IN_ZONE);
		const pixels = await pixelsOf(await canvas.exportImage());

		expect(editor.canUndo()).toBe(false);
		expect(onContextMenu).not.toHaveBeenCalled();
		expect(pixels.at(IN_ZONE)[3]).toBe(0);
	});

	test("a click on a zone passes it from neutral to team A to team B and back, an undo step each", async () => {
		const { editor, drag } = setUpWithMap();
		await mapLoaded();

		const owners: Array<Record<string, PlanDocument.TeamIndex> | null> = [];
		for (let click = 0; click < 3; click++) {
			await drag([IN_ZONE]);
			owners.push(zonesOf(editor.getDocument()));
		}

		expect(owners).toEqual([{ "0": 0 }, { "0": 1 }, {}]);
		editor.undo();
		expect(zonesOf(editor.getDocument())).toEqual({ "0": 1 });
	});

	test("a click beside the zone, a drag over it or another tool leaves it alone", async () => {
		const { editor, tools, drag } = setUpWithMap();
		await mapLoaded();

		await drag([OUTSIDE_ZONE]);
		await drag([IN_ZONE, [1000, 600]]);
		tools.set({ tool: "rectangle" });
		await drag([IN_ZONE]);

		expect(zonesOf(editor.getDocument())).toEqual({});
	});

	test("ink painted over a zone gives it to the ink's team, in the stroke's undo step", async () => {
		const { editor, tools, drag } = setUpWithMap();
		await mapLoaded();
		tools.set({ tool: "ink", ink: 2 });

		await drag([IN_ZONE]);
		expect(zonesOf(editor.getDocument())).toEqual({ "0": 1 });

		tools.set({ ink: 1 });
		await drag([IN_ZONE]);
		expect(zonesOf(editor.getDocument())).toEqual({ "0": 0 });

		editor.undo();
		expect(zonesOf(editor.getDocument())).toEqual({ "0": 1 });
		editor.undo();
		expect(zonesOf(editor.getDocument())).toEqual({});
		expect(editor.getDocument().ink.every((cell) => cell === 0)).toBe(true);
		expect(editor.canUndo()).toBe(false);
	});

	test("ink painted beside a zone, and neutral ink over it, leave it as it is", async () => {
		const { editor, tools, drag } = setUpWithMap({
			...PlanDocument.empty({ stageId: 0, mode: "SZ" }),
			objective: { mode: "SZ", zones: { "0": 1 } },
		});
		await mapLoaded();
		tools.set({ tool: "ink", ink: 1 });

		await drag([[IN_ZONE[0] + 250, IN_ZONE[1] + 250]]);
		tools.set({ ink: 0 });
		await drag([IN_ZONE]);

		expect(zonesOf(editor.getDocument())).toEqual({ "0": 1 });
	});

	test("a cancelled stroke gives the zone it took back, leaving no undo step", async () => {
		const { canvas, editor, tools, fire } = setUpWithMap();
		await mapLoaded();
		tools.set({ tool: "ink", ink: 1 });
		await nextFrame();

		fire("pointerdown", IN_ZONE);
		expect(zonesOf(editor.getDocument())).toEqual({ "0": 0 });
		canvas.cancelGesture();

		expect(zonesOf(editor.getDocument())).toEqual({});
		expect(editor.canUndo()).toBe(false);
	});

	test("is not there outside Splat Zones", async () => {
		const { editor, drag } = setUpWithMap(
			PlanDocument.empty({ stageId: 0, mode: "TC" }),
		);
		await mapLoaded();

		await drag([IN_ZONE]);

		expect(editor.canUndo()).toBe(false);
	});

	test("a right click on a zone opens its menu", async () => {
		const { rightClick, onContextMenu } = setUpWithMap();
		await mapLoaded();

		await rightClick(IN_ZONE);

		expect(onContextMenu).toHaveBeenCalledWith(
			{ type: "zone", id: "0" },
			expect.anything(),
		);
	});

	test.each([
		{ owner: undefined, color: "#ffffff" },
		{ owner: 1 as const, color: PlanDocument.DEFAULT_TEAM_COLORS[1] },
	])(
		"the zone's anchor is drawn in $color over the ink in the exported image",
		async ({ owner, color }) => {
			const plan = PlanDocument.empty({ stageId: 0, mode: "SZ" });
			plan.objective = {
				mode: "SZ",
				zones: owner === undefined ? {} : { "0": owner },
			};
			plan.ink = plan.ink.map(() => 1);
			const { canvas } = setUpWithMap(plan);
			const data = await PlanMap.loadData("0-SZ");
			await nextFrame();

			const pixels = await pixelsOf(await canvas.exportImage());
			const bounds = PlanMap.boundsOf("0-SZ");
			const [anchorX, anchorY, anchorHeight] = data!.zones![0].anchor;
			const expected = color
				.slice(1)
				.match(/../g)!
				.map((hex) => Number.parseInt(hex, 16));
			let matching = 0;
			for (let dy = -anchorHeight / 3; dy <= anchorHeight / 3; dy += 2) {
				for (let dx = -anchorHeight / 3; dx <= anchorHeight / 3; dx += 2) {
					const pixel = pixels.at([
						Math.round(anchorX + dx - bounds.x),
						Math.round(anchorY + dy - bounds.y),
					]);
					if (
						pixel[3] === 255 &&
						expected.every(
							(value, channel) => Math.abs(pixel[channel] - value) < 24,
						)
					) {
						matching++;
					}
				}
			}

			expect(matching).toBeGreaterThan(10);
		},
	);
});

describe("PlanCanvas text labels", () => {
	test("a label being typed takes the colour and size picked meanwhile", async () => {
		const { container, editor, tools, drag } = setUp();
		tools.set({ tool: "text" });

		await drag([[400, 300]]);
		const field = container.querySelector("textarea");
		await vi.waitFor(() => expect(document.activeElement).toBe(field));
		await userEvent.keyboard("go");
		tools.set({ color: "#ff4d4d", size: "L" });
		expect(field?.style.color).toBe("rgb(255, 77, 77)");
		await userEvent.keyboard("{Enter}");

		expect(editor.getDocument().drawings).toMatchObject([
			{ type: "text", text: "go", color: "#ff4d4d", size: "L" },
		]);
	});

	test("a label opened with the text tool is selected while edited, so its style can be picked", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [LABEL];
		const { container, editor, selection, tools, drag } = setUp(plan);
		tools.set({ tool: "text" });

		await drag([[420, 320]]);
		const field = container.querySelector("textarea");
		await vi.waitFor(() => expect(document.activeElement).toBe(field));
		expect(selection.get()).toEqual({ type: "drawings", ids: ["label"] });

		editor.apply({
			type: "updateDrawing",
			id: "label",
			patch: { color: "#3ddc84" },
		});
		expect(field?.style.color).toBe("rgb(61, 220, 132)");
		await userEvent.keyboard("{Enter}");

		expect(editor.getDocument().drawings).toEqual([
			{ ...LABEL, color: "#3ddc84" },
		]);
		expect(selection.get()).toBeNull();
	});
});

describe("PlanCanvas text field", () => {
	/** Opens the label for editing the way the select tool does, by double clicking it. */
	async function openLabel() {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [LABEL];
		const context = setUp(plan);
		await nextFrame();
		const rect = context.container.getBoundingClientRect();
		konvaContent(context.container).dispatchEvent(
			new MouseEvent("dblclick", {
				bubbles: true,
				clientX: rect.left + 420 / MAP_TO_CONTAINER,
				clientY: rect.top + 320 / MAP_TO_CONTAINER,
			}),
		);
		const field = context.container.querySelector("textarea")!;
		await vi.waitFor(() => expect(document.activeElement).toBe(field));
		return { ...context, field };
	}

	test("Escape throws a new label away, leaving no undo step", async () => {
		const { container, editor, tools, drag } = setUp();
		tools.set({ tool: "text" });

		await drag([[400, 300]]);
		await vi.waitFor(() =>
			expect(document.activeElement?.tagName).toBe("TEXTAREA"),
		);
		await userEvent.keyboard("go{Escape}");

		expect(editor.getDocument().drawings).toEqual([]);
		expect(editor.canUndo()).toBe(false);
		expect(container.querySelector("textarea")).toBeNull();
	});

	test("clicking away saves the label as one undo step", async () => {
		const { editor, field } = await openLabel();

		await userEvent.keyboard("hold");
		field.blur();

		expect(editor.getDocument().drawings).toEqual([{ ...LABEL, text: "hold" }]);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([LABEL]);
	});

	test("a label left blank is removed, Undo brings it back", async () => {
		const { editor } = await openLabel();

		await userEvent.keyboard("{Backspace}{Enter}");

		expect(editor.getDocument().drawings).toEqual([]);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([LABEL]);
	});

	test("a press in the field is left to it, the label not moving", async () => {
		const { editor, field } = await openLabel();
		const rect = field.getBoundingClientRect();
		const init = {
			bubbles: true,
			pointerId: 1,
			pointerType: "mouse",
			button: 0,
			buttons: 1,
			clientX: rect.left + 2,
			clientY: rect.top + 2,
		};
		field.dispatchEvent(new PointerEvent("pointerdown", init));
		field.dispatchEvent(
			new PointerEvent("pointermove", { ...init, clientX: init.clientX + 30 }),
		);
		field.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));

		expect(editor.getDocument().drawings).toEqual([LABEL]);
		expect(document.activeElement).toBe(field);
	});
});

describe("PlanCanvas resize handles", () => {
	test("dragging a rectangle's corner resizes it, one undo step", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE];
		const { editor, selection, dragHandle } = setUp(plan);
		selection.set({ type: "drawings", ids: ["rect"] });

		await dragHandle(
			[
				400 / MAP_TO_CONTAINER + HANDLE_OFFSET,
				300 / MAP_TO_CONTAINER + HANDLE_OFFSET,
			],
			[20, 20],
		);

		const resized = editor.getDocument().drawings[0];
		expect(resized).toMatchObject({ from: [200, 200] });
		const [toX, toY] = resized.type === "rectangle" ? resized.to : [0, 0];
		expect(Math.abs(toX - 500)).toBeLessThanOrEqual(1);
		expect(Math.abs(toY - 400)).toBeLessThanOrEqual(1);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([RECTANGLE]);
	});

	test("dragging a label's corner scales it from the opposite corner, one undo step", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [LABEL];
		const { editor, selection, dragHandle } = setUp(plan);
		selection.set({ type: "drawings", ids: ["label"] });

		await dragHandle(
			[
				400 / MAP_TO_CONTAINER - HANDLE_OFFSET,
				300 / MAP_TO_CONTAINER - HANDLE_OFFSET,
			],
			[-10, -10],
		);

		const scaled = editor.getDocument().drawings[0];
		expect(scaled.type === "text" ? scaled.scale : null).toBeGreaterThan(1);
		const [x, y] = scaled.type === "text" ? scaled.position : [0, 0];
		expect(x).toBeLessThan(400);
		expect(y).toBeLessThan(300);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([LABEL]);
	});
});

describe("PlanCanvas arrows", () => {
	const ARROW: PlanDocument.ArrowDrawing = {
		id: "arrow",
		type: "arrow",
		color: "#ffffff",
		size: "M",
		from: [200, 500],
		to: [1000, 500],
	};

	test("an arrow drawn from one token onto another is attached to both and follows them", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		plan.slots[4] = { ...PlanDocument.newPlayer(40), position: [1200, 600] };
		const { editor, selection, tools, drag, fire } = setUp(plan);
		tools.set({ tool: "arrow" });

		await drag([
			[610, 590],
			[900, 600],
			[1190, 610],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{
				type: "arrow",
				from: [600, 600],
				to: [1200, 600],
				fromPiece: { type: "player", slot: 0 },
				toPiece: { type: "player", slot: 4 },
			},
		]);

		editor.apply(
			PlanCommands.placePlayer(editor.getDocument(), 4, [1200, 1000]),
		);
		tools.set({ tool: "select" });
		await nextFrame();
		fire("pointerdown", [900, 800]);
		fire("pointerup", [900, 800]);

		expect(selection.get()).toEqual({
			type: "drawings",
			ids: [editor.getDocument().drawings[0].id],
		});
	});

	test("dragging a selected arrow's middle bends it, one undo step", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [ARROW];
		const { editor, selection, dragHandle } = setUp(plan);
		selection.set({ type: "drawings", ids: ["arrow"] });

		await dragHandle([600 / MAP_TO_CONTAINER, 500 / MAP_TO_CONTAINER], [0, 20]);

		const bent = editor.getDocument().drawings[0];
		expect(bent.type === "arrow" ? bent.bend : null).toBeCloseTo(100, -1);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([ARROW]);
	});

	test("dragging an arrow's end onto a token attaches it", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [1000, 800] };
		plan.drawings = [ARROW];
		const { editor, selection, dragHandle } = setUp(plan);
		selection.set({ type: "drawings", ids: ["arrow"] });

		await dragHandle(
			[1000 / MAP_TO_CONTAINER, 500 / MAP_TO_CONTAINER],
			[0, 300 / MAP_TO_CONTAINER],
		);

		expect(editor.getDocument().drawings[0]).toMatchObject({
			from: [200, 500],
			to: [1000, 800],
			toPiece: { type: "player", slot: 0 },
		});
	});
});

describe("PlanCanvas select tool", () => {
	test("a click selects a drawing, Shift+click adds another", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { selection, drag } = setUp(plan);

		await drag([[200, 250]]);
		expect(selection.get()).toEqual({ type: "drawings", ids: ["rect"] });

		await drag([[1200, 600]], { shiftKey: true });
		expect(selection.get()).toEqual({
			type: "drawings",
			ids: ["rect", "line"],
		});
	});

	test.each([
		RECTANGLE,
		{ ...RECTANGLE, id: "ellipse", type: "ellipse" } as const,
	])(
		"a $type is selected by its line, not by a click in its middle",
		async (shape) => {
			const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
			plan.drawings = [shape];
			const { selection, drag } = setUp(plan);

			await drag([[300, 250]]);
			expect(selection.get()).toBeNull();

			await drag([[300, 200]]);
			expect(selection.get()).toEqual({ type: "drawings", ids: [shape.id] });

			await drag([[300, 250]]);
			expect(selection.get()).toBeNull();
		},
	);

	test("a box selects the drawings it touches", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { selection, drag } = setUp(plan);

		await drag([
			[350, 100],
			[700, 400],
			[1100, 650],
		]);

		expect(selection.get()).toEqual({
			type: "drawings",
			ids: ["rect", "line"],
		});

		await drag([[1800, 1000]]);
		expect(selection.get()).toBeNull();
	});

	test("dragging a selected drawing moves the selection, one undo step", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { editor, selection, drag } = setUp(plan);
		selection.set({ type: "drawings", ids: ["rect", "line"] });

		await drag([
			[1200, 600],
			[1220, 620],
			[1300, 700],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{ from: [300, 300], to: [500, 400] },
			{ from: [1100, 700], to: [1500, 700] },
		]);
		editor.undo();
		expect(editor.getDocument().drawings).toEqual([RECTANGLE, LINE]);
	});

	test("a right click on a drawing selects it and opens its menu", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { selection, rightClick, onContextMenu } = setUp(plan);

		await rightClick([200, 250]);

		expect(selection.get()).toEqual({ type: "drawings", ids: ["rect"] });
		expect(onContextMenu).toHaveBeenCalledWith(
			{ type: "drawings", ids: ["rect"] },
			expect.any(Array),
		);
	});

	test("a right click on a selected drawing opens the menu of the whole selection", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE, LINE];
		const { selection, rightClick, onContextMenu } = setUp(plan);
		selection.set({ type: "drawings", ids: ["rect", "line"] });

		await rightClick([1200, 600]);

		expect(onContextMenu).toHaveBeenCalledWith(
			{ type: "drawings", ids: ["rect", "line"] },
			expect.any(Array),
		);
	});

	test("a long press on a drawing opens its menu instead of moving it", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE];
		const { editor, selection, fire, onContextMenu } = setUp(plan);
		const touch = { pointerType: "touch" };
		await nextFrame();

		fire("pointerdown", [200, 250], touch);
		await waitForLongPress();
		fire("pointermove", [300, 350], touch);
		fire("pointerup", [300, 350], touch);

		expect(selection.get()).toEqual({ type: "drawings", ids: ["rect"] });
		expect(onContextMenu).toHaveBeenCalledWith(
			{ type: "drawings", ids: ["rect"] },
			expect.any(Array),
		);
		expect(editor.getDocument().drawings).toEqual([RECTANGLE]);
	});

	test("a slow touch drag moves a token without opening its menu", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [600, 600] };
		const { editor, onContextMenu } = setUp(plan);

		await dragWithTouch([600, 600], [1000, 600]);

		expect(onContextMenu).not.toHaveBeenCalled();
		expect(editor.getDocument().slots[0]?.position).toEqual([1000, 600]);
	});

	test("a second finger landing cancels the long press", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE];
		const { fire, onContextMenu } = setUp(plan);
		await nextFrame();

		fire("pointerdown", [200, 250], { pointerType: "touch" });
		fire("pointerdown", [600, 600], { pointerType: "touch", pointerId: 2 });
		await waitForLongPress();

		expect(onContextMenu).not.toHaveBeenCalled();
	});

	test("a right click on the empty map opens no menu", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE];
		const { rightClick, onContextMenu } = setUp(plan);

		await rightClick([1500, 900]);

		expect(onContextMenu).not.toHaveBeenCalled();
	});

	test("a double click on a token over a label doesn't edit the label", async () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [LABEL];
		plan.slots[0] = { ...PlanDocument.newPlayer(40), position: [420, 320] };
		const { container } = setUp(plan);
		await nextFrame();
		const rect = container.getBoundingClientRect();

		konvaContent(container).dispatchEvent(
			new MouseEvent("dblclick", {
				bubbles: true,
				clientX: rect.left + 420 / MAP_TO_CONTAINER,
				clientY: rect.top + 320 / MAP_TO_CONTAINER,
			}),
		);

		expect(container.querySelector("textarea")).toBeNull();
	});

	test("taking another tool clears the selected drawings", () => {
		const plan = PlanDocument.empty({ stageId: null, mode: "SZ" });
		plan.drawings = [RECTANGLE];
		const { selection, tools } = setUp(plan);
		selection.set({ type: "drawings", ids: ["rect"] });

		tools.set({ tool: "pen" });

		expect(selection.get()).toBeNull();
	});

	test("undoing a drawing drops it from the selection", async () => {
		const { editor, selection, tools, drag } = setUp();
		tools.set({ tool: "line" });
		await drag([
			[100, 100],
			[300, 300],
		]);
		tools.set({ tool: "select" });
		const id = editor.getDocument().drawings[0].id;
		selection.set({ type: "drawings", ids: [id] });

		editor.undo();

		expect(selection.get()).toBeNull();
	});
});

describe("PlanCanvas on a map with a cutout", () => {
	test("fits the cutout's box to the view", async () => {
		const { drag, editor, tools } = setUp(
			PlanDocument.empty({ stageId: CUTOUT_STAGE_ID, mode: "SZ" }),
		);
		tools.set({ tool: "rectangle" });

		// the cutout is half the render, so it is drawn at twice the scale of a full render
		await drag([
			[240, 135],
			[480, 270],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{ from: [600, 338], to: [720, 405] },
		]);
	});
});

describe("PlanCanvas on a map narrower than the view", () => {
	test("the margins beside the map can be drawn on", async () => {
		const { drag, editor, tools } = setUp(
			PlanDocument.empty({ stageId: NARROW_CUTOUT_STAGE_ID, mode: "SZ" }),
		);
		tools.set({ tool: "pen" });

		await drag([
			[100, 500],
			[300, 500],
			[1500, 520],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{
				points: [
					[100, 500],
					[300, 500],
					[1500, 520],
				],
			},
		]);
	});

	test("a stroke dragged past the view's edge stops a little inside it, not cut off", async () => {
		const { drag, editor, tools } = setUp(
			PlanDocument.empty({ stageId: NARROW_CUTOUT_STAGE_ID, mode: "SZ" }),
		);
		tools.set({ tool: "arrow" });

		await drag([
			[100, 500],
			[100, 200],
			[100, -300],
		]);

		expect(editor.getDocument().drawings).toMatchObject([
			{ from: [100, 500], to: [100, 10] },
		]);
	});

	test("the exported image grows to take in drawings beside the map", async () => {
		const plan = PlanDocument.empty({
			stageId: NARROW_CUTOUT_STAGE_ID,
			mode: "SZ",
		});
		const { canvas, editor } = setUp(plan);
		const exportedWidth = async () =>
			(await pixelsOf(await canvas.exportImage())).width;

		expect(await exportedWidth()).toBe(480);

		editor.apply({
			type: "addDrawing",
			drawing: { ...LINE, from: [200, 500] },
		});

		expect(await exportedWidth()).toBeGreaterThan(1000);
	});
});

describe("PlanCanvas callouts", () => {
	/** Whether anything is drawn within a label's reach of a map point. */
	const isDrawnAround = (
		pixels: Awaited<ReturnType<typeof pixelsOf>>,
		[x, y]: PlanDocument.Point,
	) => {
		for (let dy = -4; dy <= 4; dy++) {
			for (let dx = -12; dx <= 12; dx++) {
				if (pixels.at([x + dx, y + dy])[3] > 0) return true;
			}
		}
		return false;
	};

	test("are hidden until shown, then drawn where they are", async () => {
		const { canvas } = setUp(PlanDocument.empty({ stageId: 0, mode: "SZ" }));

		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [300, 900]),
		).toBe(false);

		canvas.setCalloutsShown(true);
		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [300, 900]),
		).toBe(true);

		canvas.setCalloutsShown(false);
		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [300, 900]),
		).toBe(false);
	});

	test("one limited to other modes shows only in them", async () => {
		const { canvas, editor } = setUp(
			PlanDocument.empty({ stageId: 0, mode: "SZ" }),
		);
		canvas.setCalloutsShown(true);

		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [400, 300]),
		).toBe(false);

		editor.apply(PlanCommands.switchMode(editor.getDocument(), "TC"));
		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [400, 300]),
		).toBe(true);
	});

	test("aren't there on a blank map", async () => {
		const { canvas } = setUp();
		canvas.setCalloutsShown(true);

		expect(
			isDrawnAround(await pixelsOf(await canvas.exportImage()), [300, 900]),
		).toBe(false);
	});
});

describe("PlanCanvas tabs", () => {
	/** In the middle of Sturgeon Shipyard, inside its outline. Turf War, so no zone is drawn there. */
	const INKED_POINT: PlanDocument.Point = [960, 540];

	const inkedThenBlank = () => {
		const inked = PlanDocument.empty({ stageId: null, mode: "TW" });
		inked.ink = inked.ink.map(() => 1);
		return planOf(inked, PlanDocument.empty({ stageId: null, mode: "TW" }));
	};

	/** How opaque the board is on screen at a map point, 0–255: only the ink on a blank map. */
	const inkAlphaAt = (container: HTMLElement, [x, y]: PlanDocument.Point) => {
		const boardCanvas = container.querySelectorAll("canvas")[0];
		const scale = boardCanvas.width / CONTAINER_SIZE.width;

		return boardCanvas
			.getContext("2d")!
			.getImageData(
				Math.round((x / MAP_TO_CONTAINER) * scale),
				Math.round((y / MAP_TO_CONTAINER) * scale),
				1,
				1,
			).data[3];
	};

	test("the ink of the tab left is gone once the switch has ended", async () => {
		const { canvas, container, editor } = setUp(inkedThenBlank());
		await canvas.exportImage();
		await vi.waitFor(() =>
			expect(inkAlphaAt(container, INKED_POINT)).toBeGreaterThan(0),
		);

		editor.setActiveTab("tab00002");

		await vi.waitFor(() => expect(inkAlphaAt(container, INKED_POINT)).toBe(0));
	});

	test("a turn of the wheel ends the switch", async () => {
		const { canvas, container, editor } = setUp(inkedThenBlank());
		await canvas.exportImage();
		await vi.waitFor(() =>
			expect(inkAlphaAt(container, INKED_POINT)).toBeGreaterThan(0),
		);

		editor.setActiveTab("tab00002");
		container.dispatchEvent(
			new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: 0 }),
		);
		await nextFrame();
		await nextFrame();

		// the ink left would still be crawling off the middle of the map
		expect(inkAlphaAt(container, INKED_POINT)).toBe(0);
	});

	test("shows the tab at once for a user who asked for reduced motion", async () => {
		vi.spyOn(window, "matchMedia").mockImplementation(
			(query) =>
				({
					matches: query === "(prefers-reduced-motion: reduce)",
				}) as MediaQueryList,
		);
		const { canvas, container, editor } = setUp(inkedThenBlank());
		await canvas.exportImage();
		await vi.waitFor(() =>
			expect(inkAlphaAt(container, INKED_POINT)).toBeGreaterThan(0),
		);

		editor.setActiveTab("tab00002");
		await nextFrame();
		await nextFrame();

		expect(inkAlphaAt(container, INKED_POINT)).toBe(0);
	});

	test("the exported image is of the tab shown, also during the switch to it", async () => {
		const { canvas, editor } = setUp(inkedThenBlank());
		const inked = await pixelsOf(await canvas.exportImage());
		expect(inked.at(INKED_POINT)[3]).toBeGreaterThan(0);

		editor.setActiveTab("tab00002");
		const blank = await pixelsOf(await canvas.exportImage());

		expect(blank.at(INKED_POINT)[3]).toBe(0);
	});

	test("a press ends the switch, the tool working on the tab shown", async () => {
		const { editor, tools, drag } = setUp(inkedThenBlank());
		tools.set({ tool: "line" });

		editor.setActiveTab("tab00002");
		await drag([
			[100, 100],
			[300, 100],
		]);

		expect(editor.getDocument().drawings).toMatchObject([{ type: "line" }]);
		expect(editor.getPlan().tabs[0].board.drawings).toEqual([]);
	});

	test.each<{
		why: string;
		selected: PlanSelection.Selection;
		kept: boolean;
	}>([
		{
			why: "keeps a selected player the tab shown has too",
			selected: { type: "player", slot: 0 },
			kept: true,
		},
		{
			why: "clears a selected player the tab shown doesn't have",
			selected: { type: "player", slot: 1 },
			kept: false,
		},
		{
			why: "clears selected drawings",
			selected: { type: "drawings", ids: ["rect"] },
			kept: false,
		},
	])("a switch $why", ({ selected, kept }) => {
		const first = PlanDocument.empty({ stageId: null, mode: "SZ" });
		first.slots[0] = { ...PlanDocument.newPlayer(40), position: [300, 300] };
		first.slots[1] = { ...PlanDocument.newPlayer(50), position: [300, 500] };
		first.drawings = [RECTANGLE];
		const second = { ...first, slots: first.slots.with(1, null), drawings: [] };
		const { editor, selection } = setUp(planOf(first, second));
		selection.set(selected);

		editor.setActiveTab("tab00002");

		expect(selection.get()).toEqual(kept ? selected : null);
	});
});

describe("PlanCanvas.exportImage", () => {
	test("is the whole map at the render's size, whatever the zoom", async () => {
		const { canvas, container } = setUp({
			...PlanDocument.empty({ stageId: null, mode: "SZ" }),
			drawings: [LINE],
		});
		await nextFrame();
		container.dispatchEvent(
			new WheelEvent("wheel", {
				bubbles: true,
				cancelable: true,
				deltaY: -400,
				clientX: container.getBoundingClientRect().left + 10,
				clientY: container.getBoundingClientRect().top + 10,
			}),
		);

		const pixels = await pixelsOf(await canvas.exportImage());

		expect([pixels.width, pixels.height]).toEqual([
			PlanDocument.MAP_SIZE.width,
			PlanDocument.MAP_SIZE.height,
		]);
		expect(pixels.at([1200, 600])).toEqual([255, 77, 77, 255]);
		expect(pixels.at([1200, 640])[3]).toBe(0);
	});

	test("is the cutout's box of a map with a cutout", async () => {
		const { canvas } = setUp({
			...PlanDocument.empty({ stageId: CUTOUT_STAGE_ID, mode: "SZ" }),
			drawings: [LINE],
		});

		const pixels = await pixelsOf(await canvas.exportImage());

		expect([pixels.width, pixels.height]).toEqual([960, 540]);
		expect(pixels.at([1200 - 480, 600 - 270])).toEqual([255, 77, 77, 255]);
	});

	test("saves a label being typed into it", async () => {
		const { canvas, container, tools, drag, editor } = setUp();
		tools.set({ tool: "text" });
		await drag([[400, 300]]);
		const field = container.querySelector("textarea");
		await vi.waitFor(() => expect(document.activeElement).toBe(field));
		await userEvent.keyboard("push");

		await canvas.exportImage();

		expect(editor.getDocument().drawings).toMatchObject([{ text: "push" }]);
	});
});

async function pixelsOf(blob: Blob) {
	const bitmap = await createImageBitmap(blob);
	const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
		"2d",
	)!;
	context.drawImage(bitmap, 0, 0);

	return {
		width: bitmap.width,
		height: bitmap.height,
		at: ([x, y]: PlanDocument.Point) => [
			...context.getImageData(x, y, 1, 1).data,
		],
	};
}

function konvaContent(container: HTMLElement) {
	return container.querySelector<HTMLElement>(".konvajs-content") ?? container;
}

function nextFrame() {
	return new Promise((resolve) => requestAnimationFrame(resolve));
}

/** Longer than a press has to be held to count as a long press. */
function waitForLongPress() {
	return new Promise((resolve) => setTimeout(resolve, 600));
}

/** Konva's own drags follow mouse events on the window. */
async function dragWithMouse(from: PlanDocument.Point, to: PlanDocument.Point) {
	await nextFrame();
	const container =
		document.querySelector<HTMLElement>(".konvajs-content")!.parentElement!;
	const rect = container.getBoundingClientRect();
	const at = ([mapX, mapY]: PlanDocument.Point, buttons = 1) => ({
		bubbles: true,
		cancelable: true,
		button: 0,
		buttons,
		clientX: rect.left + mapX / MAP_TO_CONTAINER,
		clientY: rect.top + mapY / MAP_TO_CONTAINER,
	});
	konvaContent(container).dispatchEvent(new MouseEvent("mousedown", at(from)));
	for (const share of [0.25, 0.5, 0.75, 1]) {
		window.dispatchEvent(
			new MouseEvent(
				"mousemove",
				at([
					from[0] + (to[0] - from[0]) * share,
					from[1] + (to[1] - from[1]) * share,
				]),
			),
		);
	}
	window.dispatchEvent(new MouseEvent("mouseup", at(to, 0)));
	await nextFrame();
}

/** A finger drag taking longer than a long press, whose moves come as touch events like on a phone. */
async function dragWithTouch(from: PlanDocument.Point, to: PlanDocument.Point) {
	await nextFrame();
	const content = document.querySelector<HTMLElement>(".konvajs-content")!;
	const rect = content.parentElement!.getBoundingClientRect();
	const clientPoint = ([mapX, mapY]: PlanDocument.Point) => ({
		clientX: rect.left + mapX / MAP_TO_CONTAINER,
		clientY: rect.top + mapY / MAP_TO_CONTAINER,
	});
	const touchEvent = (type: string, point: PlanDocument.Point) => {
		const touch = new Touch({
			identifier: 1,
			target: content,
			...clientPoint(point),
		});
		return new TouchEvent(type, {
			bubbles: true,
			cancelable: true,
			touches: type === "touchend" ? [] : [touch],
			changedTouches: [touch],
		});
	};
	content.dispatchEvent(
		new PointerEvent("pointerdown", {
			bubbles: true,
			cancelable: true,
			pointerId: 1,
			pointerType: "touch",
			isPrimary: true,
			button: 0,
			buttons: 1,
			...clientPoint(from),
		}),
	);
	content.dispatchEvent(touchEvent("touchstart", from));
	for (const share of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]) {
		await new Promise((resolve) => setTimeout(resolve, 100));
		window.dispatchEvent(
			touchEvent("touchmove", [
				from[0] + (to[0] - from[0]) * share,
				from[1] + (to[1] - from[1]) * share,
			]),
		);
	}
	window.dispatchEvent(touchEvent("touchend", to));
	await nextFrame();
}
