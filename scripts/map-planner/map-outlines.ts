// The outline of a map as the map scripts find it: the detection
// (outline-detection.ts) run on the map's MINI render with the map's own
// settings below, the only per-map knowledge there is. A misread is fixed in
// the detection when it is general, here when it is one map's quirk.

import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import { MAP_SIZE } from "../../app/features/map-planner/core/PlanDocument";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import type { StageId } from "../../app/modules/in-game-lists/types";
import { renderFileName } from "./map-files";
import {
	detectOutline,
	type RawImage,
	type StageListener,
} from "./outline-detection";

/**
 * Maps kept within the outline of another mode of the same stage (the renders line up), for a
 * backdrop with something sharp touching the map that no rule tells apart from it.
 */
const BOUNDED_BY: Partial<Record<PlanMap.MapKey, PlanMap.MapKey>> = {
	// a bokeh ball at the top left corner
	"20-SZ": "20-CB",
	// a dotted ball at the top edge
	"24-TW": "24-SZ",
	"24-TC": "24-SZ",
	"24-RM": "24-SZ",
};

/**
 * A point in each gap of a stage's map the backdrop shows through, by stage. The renders of a
 * stage's modes line up, so the points hold for all of them (Mahi-Mahi Resort's low tide aside).
 * Told, not detected: a smooth floor, pool or spawn pad looks just like a gap.
 */
const HOLES: Partial<Record<StageId, Point[]>> = {
	// a wedge between two walls left of the top spawn
	19: [[1170, 229]],
	// a pocket between a grate and a wall at the top edge
	17: [[961, 291]],
};

/** The map's outline found in its render in `rendersDir`, `null` without a render. */
export async function outlineOf(
	rendersDir: string,
	key: PlanMap.MapKey,
	{ onStage }: { onStage?: StageListener } = {},
) {
	const render = await readRender(rendersDir, key);
	if (!render) return null;

	const boundKey = BOUNDED_BY[key];
	const boundRender = boundKey ? await readRender(rendersDir, boundKey) : null;
	const { stageId, variant } = PlanMap.parseKey(key)!;

	return detectOutline(render, {
		holes: variant ? [] : (HOLES[stageId] ?? []),
		bound: boundRender
			? await outlineMask(detectOutline(boundRender))
			: undefined,
		onStage,
	});
}

/** The map's MINI render as raw RGB pixels, `null` when `rendersDir` has none. */
export async function readRender(
	rendersDir: string,
	key: PlanMap.MapKey,
): Promise<RawImage | null> {
	const path = join(rendersDir, renderFileName(key));
	if (!existsSync(path)) return null;

	const { data, info } = await sharp(path)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return {
		width: info.width,
		height: info.height,
		channels: info.channels,
		data,
	};
}

/** The outline filled, 1 inside, over the whole render. */
export async function outlineMask(outline: Point[][]) {
	const path = outline
		.map((polygon) => `M${polygon.map(([x, y]) => `${x} ${y}`).join(" L")} Z`)
		.join(" ");
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${MAP_SIZE.width}" height="${MAP_SIZE.height}"><path fill="white" fill-rule="evenodd" d="${path}"/></svg>`;
	const pixels = await sharp(Buffer.from(svg))
		.ensureAlpha()
		.extractChannel(3)
		.raw()
		.toBuffer();

	return Uint8Array.from(pixels, (value) => (value >= 128 ? 1 : 0));
}
