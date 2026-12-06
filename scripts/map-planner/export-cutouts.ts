/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Cuts every map out of its MINI render again with its settings in
 * app/features/map-planner/map-cutout-settings.json: the cutouts into the assets checkout
 * (see `writePlannerImage`), where each sits in app/features/map-planner/map-cutouts.json and the outlines into
 * app/features/map-planner/maps/. For after a change to the cutting itself; one map's settings
 * are changed, and its files written, on the map tool's page (/plans/map-tool).
 *
 *   pnpm planner:export-cutouts <assets repo>/assets/planner-maps [map keys...]
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import {
	exportCutout,
	readCutoutSettings,
} from "../../app/features/map-planner/plans-map-files.server";
import { renderFileName } from "./render-files";

const [rendersDir, ...onlyKeys] = process.argv.slice(2);

if (!rendersDir || !existsSync(rendersDir)) {
	console.error(
		"Usage: pnpm planner:export-cutouts <assets repo>/assets/planner-maps [map keys...]",
	);
	process.exit(1);
}

for (const key of PlanMap.allKeys()) {
	if (onlyKeys.length > 0 && !onlyKeys.includes(key)) continue;

	const renderPath = join(rendersDir, renderFileName(key));
	if (!existsSync(renderPath)) {
		console.warn(`${key}: no render at ${renderPath}`);
		continue;
	}

	const box = await exportCutout({
		key,
		render: renderPath,
		settings: readCutoutSettings(key),
	});
	console.info(
		box
			? `${key}: ${box.width}×${box.height} at ${box.x},${box.y}`
			: `${key}: nothing left of the render, no cutout`,
	);
}
