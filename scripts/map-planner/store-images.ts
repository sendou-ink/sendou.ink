/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Stores the planner's images of a folder laid out as the planner's folder of the assets
 * checkout (`cutouts/<key>.avif`, `ink-masks/<key>.webp`, `zones/<key>-<n>.webp`,
 * `rainmaker-counts/<key>.webp`, `rainmaker.avif`) there. For images made outside the map
 * tool, e.g. by the map build of super-splat3.
 *
 *   pnpm planner:store-images <folder>
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { writePlannerImage } from "../../app/features/map-planner/plans-map-files.server";

const [sourceDir] = process.argv.slice(2);

if (!sourceDir || !existsSync(sourceDir)) {
	console.error("Usage: pnpm planner:store-images <folder>");
	process.exit(1);
}

let stored = 0;
for (const path of filesIn(sourceDir)) {
	writePlannerImage(relative(sourceDir, path), readFileSync(path));
	stored++;
}
console.info(`Stored ${stored} images`);

function filesIn(dir: string): string[] {
	return readdirSync(dir)
		.filter((name) => !name.startsWith("."))
		.flatMap((name) => {
			const path = join(dir, name);
			return statSync(path).isDirectory() ? filesIn(path) : [path];
		});
}
