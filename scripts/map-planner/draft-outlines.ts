/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Finds the outline of every map in its MINI render (see map-outlines.ts) and writes it into the
 * map's data file. Check the result with `pnpm planner:review-cutouts` after exporting.
 *
 *   pnpm planner:draft-outlines <assets repo>/assets/planner-maps [map keys...]
 */
import { existsSync } from "node:fs";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import { readMapData, writeMapData } from "./map-files";
import { outlineOf } from "./map-outlines";

const [rendersDir, ...onlyKeys] = process.argv.slice(2);

if (!rendersDir || !existsSync(rendersDir)) {
	console.error(
		"Usage: pnpm planner:draft-outlines <assets repo>/assets/planner-maps [map keys...]",
	);
	process.exit(1);
}

for (const key of PlanMap.allKeys()) {
	if (onlyKeys.length > 0 && !onlyKeys.includes(key)) continue;

	const outline = await outlineOf(rendersDir, key);
	if (!outline) {
		console.warn(`${key}: no render`);
		continue;
	}

	writeMapData(key, { ...readMapData(key), outline });
	console.info(`${key}: ${outline.flat().length} points`);
}
