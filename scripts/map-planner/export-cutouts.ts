/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Writes the cutout of every map with an outline: its MINI render cropped to the outline and
 * transparent outside it, into public/planner-cutouts/, and records where each sits in
 * app/features/map-planner/map-cutouts.json.
 *
 *   pnpm planner:export-cutouts <assets repo>/assets/planner-maps [map keys...]
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import {
	CUTOUTS_OUTPUT_DIR,
	exportCutout,
	readMapData,
	renderFileName,
} from "./map-files";

const [rendersDir, ...onlyKeys] = process.argv.slice(2);

if (!rendersDir || !existsSync(rendersDir)) {
	console.error(
		"Usage: pnpm planner:export-cutouts <assets repo>/assets/planner-maps [map keys...]",
	);
	process.exit(1);
}

for (const key of PlanMap.allKeys()) {
	if (onlyKeys.length > 0 && !onlyKeys.includes(key)) continue;

	const data = readMapData(key);
	if (!data) continue;

	const renderPath = join(rendersDir, renderFileName(key));
	if (!existsSync(renderPath)) {
		console.warn(`${key}: no render at ${renderPath}`);
		continue;
	}

	const cutout = await exportCutout({
		key,
		render: renderPath,
		outline: data.outline,
	});
	console.info(
		cutout
			? `${key}: ${cutout.width}×${cutout.height} at ${cutout.x},${cutout.y}`
			: `${key}: no outline, no cutout`,
	);
}

console.info(`Cutouts in ${CUTOUTS_OUTPUT_DIR}`);
