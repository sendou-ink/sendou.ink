// The MINI renders the map scripts read, from the assets repo's `planner-maps`
// folder, and a map's outline as pixels.

import { existsSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import { MAP_SIZE } from "../../app/features/map-planner/core/PlanDocument";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import type { RawImage } from "./image-ops";

/** File name of the map's MINI render in the assets repo's `planner-maps` folder. */
export function renderFileName(key: PlanMap.MapKey) {
	const { stageId, mode, variant } = PlanMap.parseKey(key)!;

	return `${stageId}-${mode}-MINI${variant === "lowTide" ? "-DOWN" : ""}.png`;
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
