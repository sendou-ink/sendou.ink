import { afterEach, describe, expect, test, vi } from "vitest";
import * as MapProjection from "../core/MapProjection";
import * as MapRainmaker from "../core/MapRainmaker";
import * as PlanDocument from "../core/PlanDocument";
import * as PlanMap from "../core/PlanMap";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";
import * as RainmakerCountLayer from "./RainmakerCountLayer";

const KEY = "2-RM";
const BOX = PlanMap.cutoutOf(KEY)!;
/** A piece of floor in the count image, in its pixels, with a block nobody stands on in it. */
const FLOOR = { x: 400, y: 300, width: 200, height: 200 };
const BLOCK = { x: 480, y: 380, width: 40, height: 40 };
/** Team A's counts on the floor before and after it broke a checkpoint; team B's are still full there. */
const COUNTS: [number, number] = [80, 40];
const ON_FLOOR: PlanDocument.Point = [BOX.x + 450, BOX.y + 350];
const ON_BLOCK: PlanDocument.Point = [BOX.x + 500, BOX.y + 400];
/** The middle of the first pixel of the floor a number is written on. */
const FIRST_LABEL: PlanDocument.Point = [BOX.x + 408.5, BOX.y + 312.5];

vi.mock("../plans-urls", async (importOriginal) => ({
	...(await importOriginal<typeof import("../plans-urls")>()),
	plannerRainmakerCountsUrl: () => countImageUrl(),
}));

function countImageUrl() {
	const canvas = window.document.createElement("canvas");
	canvas.width = BOX.width * 2;
	canvas.height = BOX.height;
	const context = canvas.getContext("2d")!;
	const fill = (
		team: number,
		{ x, y, width, height }: typeof FLOOR,
		pixel: MapRainmaker.PixelCounts,
	) => {
		context.fillStyle = `rgb(${MapRainmaker.toImagePixel(pixel).join(", ")})`;
		context.fillRect(team * BOX.width + x, y, width, height);
	};
	fill(0, { ...BOX, x: 0, y: 0 }, { counts: [0, 0], share: 0 });
	fill(1, { ...BOX, x: 0, y: 0 }, { counts: [0, 0], share: 0 });
	fill(0, FLOOR, { counts: COUNTS, share: 1 });
	fill(1, FLOOR, { counts: [100, 100], share: 1 });
	fill(0, BLOCK, { counts: [0, 0], share: 0 });
	fill(1, BLOCK, { counts: [0, 0], share: 0 });

	return canvas.toDataURL("image/png");
}

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
});

/** The count layer on Hagglefish Market's Rainmaker map with the count image above, team A's count shown. */
async function setUp({
	marks = [],
	clearedCheckpoints = [],
}: {
	marks?: PlanMap.MapMark[];
	clearedCheckpoints?: string[];
} = {}) {
	const projection = (await PlanMap.loadData(KEY))!.projection!;
	const container = window.document.createElement("div");
	window.document.body.append(container);
	const stage = new Konva.Stage({
		container,
		width: PlanDocument.MAP_SIZE.width,
		height: PlanDocument.MAP_SIZE.height,
	});
	const parent = new Konva.Layer({ listening: false });
	stage.add(parent);
	cleanup = () => {
		stage.destroy();
		container.remove();
	};

	const empty = PlanDocument.empty({ stageId: 2, mode: "RM" });
	const document: PlanDocument.PlanDocument = {
		...empty,
		objective: { ...empty.objective, mode: "RM", clearedCheckpoints },
	} as PlanDocument.PlanDocument;
	const view: BoardView = {
		getDocument: () => document,
		leaving: () => null,
		landing: () => null,
		subscribe: () => () => {},
		settle: () => {},
		destroy: () => {},
	};
	const onCountsLoaded = vi.fn();
	const layer = RainmakerCountLayer.create({ parent, view, onCountsLoaded });
	layer.setMap(KEY, { marks, projection });
	layer.setTeam(0);
	await layer.ready();

	/** The pixels the layer has drawn in a box of the stage around a point. */
	const pixelsAround = ([x, y]: PlanDocument.Point, reach: number) => {
		parent.draw();
		const canvas = container.querySelector("canvas")!;
		const scale = canvas.width / stage.width();
		const { data: pixels } = canvas
			.getContext("2d")!
			.getImageData(
				(x - reach) * scale,
				(y - reach) * scale,
				reach * 2 * scale,
				reach * 2 * scale,
			);
		const colours: number[][] = [];
		for (let index = 0; index < pixels.length; index += 4) {
			colours.push([...pixels.subarray(index, index + 4)]);
		}
		return colours;
	};
	const whitePixelsAround = (point: PlanDocument.Point) =>
		pixelsAround(point, 8).filter(
			([red, green, blue]) => Math.min(red, green, blue) > 235,
		).length;

	return { layer, projection, onCountsLoaded, pixelsAround, whitePixelsAround };
}

describe("RainmakerCountLayer.create", () => {
	test("colours the floor the count image has counts for, and leaves the rest as it is", async () => {
		const { pixelsAround, onCountsLoaded } = await setUp();

		expect(onCountsLoaded).toHaveBeenCalledTimes(1);
		expect(pixelsAround(ON_FLOOR, 1).every(([, , , alpha]) => alpha > 0)).toBe(
			true,
		);
		expect(
			pixelsAround(ON_BLOCK, 1).every(([, , , alpha]) => alpha === 0),
		).toBe(true);
	});

	test("tells each team's count on the floor, none where nobody stands", async () => {
		const { layer } = await setUp();

		expect(layer.countsAt(ON_FLOOR)).toEqual([COUNTS[0], 100]);
		expect(layer.countsAt(ON_BLOCK)).toBeNull();
		expect(layer.countsAt([5, 5])).toBeNull();
	});

	test("tells the count from the goal once the team has broken a checkpoint", async () => {
		const { layer } = await setUp({ clearedCheckpoints: ["1-0"] });

		expect(layer.countsAt(ON_FLOOR)).toEqual([COUNTS[1], 100]);
	});

	test("writes the count here and there, but not under one of the map's marks", async () => {
		const plain = await setUp();
		expect(plain.whitePixelsAround(FIRST_LABEL)).toBeGreaterThan(5);
		cleanup?.();

		const covered = await setUp({
			marks: [
				{
					kind: "spawn",
					team: 0,
					at: MapProjection.toWorld(plain.projection, FIRST_LABEL, 0),
					yaw: 0,
				},
			],
		});
		expect(covered.whitePixelsAround(FIRST_LABEL)).toBe(0);
	});

	test("draws nothing while no team's count is asked for", async () => {
		const { layer, pixelsAround } = await setUp();

		layer.setTeam(null);

		expect(
			pixelsAround(ON_FLOOR, 1).every(([, , , alpha]) => alpha === 0),
		).toBe(true);
	});
});
