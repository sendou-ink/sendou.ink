/** biome-ignore-all lint/suspicious/noConsole: CLI script output */
/**
 * Finds the zones of every Splat Zones map in its MINI render (see map-zones.ts) and writes them
 * into the map's data file, next to its outline (the map needs its cutout first), and builds the
 * planner's anchor icon from all their anchors into app/features/map-planner/zone-anchor.png
 * (see zone-anchor.ts), so it always drafts every map. Writes
 * `scripts/output/planner-review/zones.png`, the zones and anchors drawn over each render, for
 * checking them by eye.
 *
 *   pnpm planner:draft-zones <assets repo>/assets/planner-maps
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import {
	readMapData,
	writeMapData,
} from "../../app/features/map-planner/plans-map-files.server";
import type { RawImage } from "./image-ops";
import { zonesOf } from "./map-zones";
import { readRender } from "./render-files";
import { anchorIcon } from "./zone-anchor";

const SHEET_PATH = resolve("scripts/output/planner-review/zones.png");
const ANCHOR_PATH = resolve("app/features/map-planner/zone-anchor.png");
/** Side of the render around a map's zones shown on the sheet, in render pixels, and its zoom. */
const TILE_SIZE = 320;
const TILE_ZOOM = 1.5;
const COLUMNS = 5;
const LABEL_HEIGHT = 22;

const [rendersDir] = process.argv.slice(2);

if (!rendersDir || !existsSync(rendersDir)) {
	console.error(
		"Usage: pnpm planner:draft-zones <assets repo>/assets/planner-maps",
	);
	process.exit(1);
}

const drafted: Array<{
	key: PlanMap.MapKey;
	data: PlanMap.MapData;
	zones: PlanMap.MapZone[];
	render: RawImage;
}> = [];
for (const key of PlanMap.allKeys()) {
	if (PlanMap.parseKey(key)!.mode !== "SZ") continue;

	const data = readMapData(key);
	const render = await readRender(rendersDir, key);
	if (!data || !render) {
		console.warn(`${key}: no outline or no render, export the cutouts first`);
		continue;
	}

	const zones = await zonesOf(rendersDir, key, data.outline);
	drafted.push({ key, data, zones: zones ?? [], render });
	console.info(
		`${key}: ${zones?.length ?? 0} zone(s), ${(zones ?? []).map((zone) => zone.area.length).join(" + ")} points`,
	);
}

const samples = drafted.flatMap(({ zones, render }) =>
	zones.map((zone) => ({ render, anchor: zone.anchor })),
);
const icon = await anchorIcon(samples);
writeFileSync(ANCHOR_PATH, icon.png);
console.info(`Anchor icon from ${samples.length} anchors in ${ANCHOR_PATH}`);

const tiles: OverlayOptions[] = [];
let sampleIndex = 0;
for (const { key, data, zones } of drafted) {
	const lined = zones.map((zone) => ({
		...zone,
		anchor: icon.anchors[sampleIndex++],
	}));
	writeMapData(key, { ...data, zones: lined });

	const index = tiles.length;
	const tileSide = TILE_SIZE * TILE_ZOOM;
	tiles.push({
		input: await sheetTile(rendersDir, key, lined),
		left: (index % COLUMNS) * tileSide,
		top: Math.floor(index / COLUMNS) * (tileSide + LABEL_HEIGHT),
	});
}

if (tiles.length > 0) {
	const tileSide = TILE_SIZE * TILE_ZOOM;
	mkdirSync(join(SHEET_PATH, ".."), { recursive: true });
	await sharp({
		create: {
			width: Math.min(tiles.length, COLUMNS) * tileSide,
			height: Math.ceil(tiles.length / COLUMNS) * (tileSide + LABEL_HEIGHT),
			channels: 3,
			background: "#000",
		},
	})
		.composite(tiles)
		.png()
		.toFile(SHEET_PATH);
	console.info(`Zones drawn over the renders in ${SHEET_PATH}`);
}

/** The render around the zones with their polygons, corners and anchors' boxes drawn, under a label. */
async function sheetTile(
	renders: string,
	key: PlanMap.MapKey,
	zones: PlanMap.MapZone[],
) {
	const render = (await readRender(renders, key))!;
	const points = zones.flatMap((zone) => zone.area);
	const centre = points.reduce<Point>(
		(sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length],
		[0, 0],
	);
	const left = Math.round(
		Math.min(Math.max(centre[0] - TILE_SIZE / 2, 0), render.width - TILE_SIZE),
	);
	const top = Math.round(
		Math.min(Math.max(centre[1] - TILE_SIZE / 2, 0), render.height - TILE_SIZE),
	);

	const shapes = zones
		.map(({ area: zone, anchor: [anchorX, anchorY, anchorHeight] }, id) => {
			const anchorBox = `<rect x="${anchorX - anchorHeight / 2}" y="${anchorY - anchorHeight / 2}" width="${anchorHeight}" height="${anchorHeight}" fill="none" stroke="#ff00ff" stroke-width="1"/>`;
			return (
				`<path fill="none" stroke="#00ffff" stroke-width="1" d="M${zone.map(([x, y]) => `${x} ${y}`).join(" L")} Z"/>` +
				zone
					.map(
						([x, y]) => `<circle cx="${x}" cy="${y}" r="1.5" fill="#ffff00"/>`,
					)
					.join("") +
				`<text x="${zone[0][0]}" y="${zone[0][1] - 4}" fill="#00ffff" font-size="14">${id}</text>` +
				anchorBox
			);
		})
		.join("");
	const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${render.width}" height="${render.height}">${shapes}</svg>`;
	const withZones = await sharp(render.data, {
		raw: { width: render.width, height: render.height, channels: 3 },
	})
		.composite([{ input: Buffer.from(overlay) }])
		.png()
		.toBuffer();

	const tileSide = TILE_SIZE * TILE_ZOOM;
	const zoomed = await sharp(withZones)
		.extract({ left, top, width: TILE_SIZE, height: TILE_SIZE })
		.resize(tileSide, tileSide)
		.png()
		.toBuffer();
	const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${tileSide}" height="${LABEL_HEIGHT}"><text x="4" y="16" fill="#ffffff" font-size="15">${key}: ${zones.length} zone(s), render ${left},${top}</text></svg>`;

	return sharp({
		create: {
			width: tileSide,
			height: tileSide + LABEL_HEIGHT,
			channels: 3,
			background: "#000",
		},
	})
		.composite([
			{ input: Buffer.from(label), left: 0, top: 0 },
			{ input: zoomed, left: 0, top: LABEL_HEIGHT },
		])
		.png()
		.toBuffer();
}
