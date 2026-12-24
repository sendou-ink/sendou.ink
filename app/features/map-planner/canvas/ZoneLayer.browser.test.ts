import { afterEach, describe, expect, test } from "vitest";
import * as PlanDocument from "../core/PlanDocument";
import type { MapZone } from "../core/PlanMap";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";
import * as ZoneLayer from "./ZoneLayer";

const ZONE: MapZone = {
	area: [
		[40, 40],
		[160, 40],
		[160, 160],
		[40, 160],
	],
	anchor: [100, 100, 60],
};

const board = (owner?: PlanDocument.TeamIndex): PlanDocument.PlanDocument => ({
	...PlanDocument.empty({ stageId: 0, mode: "SZ" }),
	objective: { mode: "SZ", zones: owner === undefined ? {} : { "0": owner } },
});

let cleanup: (() => void) | null = null;

afterEach(() => {
	cleanup?.();
	cleanup = null;
});

/** A zone layer drawing what `shown` says, which the test changes as a view in a tab switch would. */
async function setUp(document: PlanDocument.PlanDocument) {
	const container = window.document.createElement("div");
	window.document.body.append(container);
	const stage = new Konva.Stage({ container, width: 200, height: 200 });
	const layer = new Konva.Layer({ listening: false });
	stage.add(layer);
	cleanup = () => {
		stage.destroy();
		container.remove();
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
	const zones = ZoneLayer.create({ parent: layer, view });
	zones.setZones("0-SZ", [ZONE]);
	await zones.ready();

	/** How solid and how blue the zone's anchor is drawn: the sums of its pixels' alpha and blue. */
	const anchor = () => {
		layer.draw();
		const canvas = container.querySelector("canvas")!;
		const scale = canvas.width / stage.width();
		const [x, y, height] = ZONE.anchor;
		const { data } = canvas
			.getContext("2d")!
			.getImageData(
				(x - height / 2) * scale,
				(y - height / 2) * scale,
				height * scale,
				height * scale,
			);
		let alpha = 0;
		let blue = 0;
		for (let index = 0; index < data.length; index += 4) {
			alpha += data[index + 3];
			blue += data[index + 2];
		}
		return { alpha, blue };
	};

	return { zones, shown, anchor };
}

describe("ZoneLayer.create", () => {
	test("a zone changing hands in a tab switch goes from one team's colour to the other's without thinning out", async () => {
		const { shown, anchor } = await setUp(board(0));
		const start = anchor();

		shown.document = board(1);
		shown.leaving = { document: board(0), progress: 0.5 };
		const halfway = anchor();
		shown.leaving = null;
		const end = anchor();

		expect(start.alpha).toBeGreaterThan(0);
		expect(halfway.alpha).toBeGreaterThanOrEqual(start.alpha * 0.99);
		expect(end.blue).toBeLessThan(start.blue * 0.9);
		expect(halfway.blue).toBeLessThan(start.blue);
		expect(halfway.blue).toBeGreaterThan(end.blue);
	});

	test("draws a zone both tabs give the same team as it is, all through the switch", async () => {
		const { shown, anchor } = await setUp(board(0));
		const start = anchor();

		shown.document = board(0);
		shown.leaving = { document: board(0), progress: 0.5 };

		expect(anchor()).toEqual(start);
	});

	test("a zone is at its anchor icon too, even where the icon is outside its area", async () => {
		const { zones } = await setUp(board());
		zones.setZones("0-SZ", [{ ...ZONE, anchor: [100, 170, 60] }]);

		expect(zones.zoneAt([100, 185])).toBe("0");
		expect(zones.zoneAt([100, 200])).toBeNull();
	});

	test("hidden zones aren't drawn and aren't at any point, until they are shown again", async () => {
		const { zones, anchor } = await setUp(board());
		const shownAnchor = anchor();

		zones.setShown(false);

		expect(anchor().alpha).toBe(0);
		expect(zones.zoneAt([100, 100])).toBeNull();

		zones.setShown(true);

		expect(anchor()).toEqual(shownAnchor);
		expect(zones.zoneAt([100, 100])).toBe("0");
	});
});
