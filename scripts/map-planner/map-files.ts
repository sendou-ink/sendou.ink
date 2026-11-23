// Reads and writes the map data files and exports the cutout images. Paths
// are relative to the checkout, where the map scripts run.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import sharp from "sharp";
import * as v from "valibot";
import {
	MAP_SIZE,
	type Point,
} from "../../app/features/map-planner/core/PlanDocument";
import type { Box } from "../../app/features/map-planner/core/PlanGeometry";
import * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import { cutoutPixels } from "./cutout-image";

/** Where the export writes the cutouts, served from public/ while the map planner is developed. */
export const CUTOUTS_OUTPUT_DIR = resolve("public/planner-cutouts");

const MAPS_DIR = resolve("app/features/map-planner/maps");
const CUTOUTS_MANIFEST_PATH = resolve(
	"app/features/map-planner/map-cutouts.json",
);
/** AVIF quality of the cutouts, the renders being soft already. */
const CUTOUT_QUALITY = 70;
/** Line width Biome formats JSON to, so the files written stay as Biome leaves them. */
const JSON_LINE_WIDTH = 80;

type CutoutEntry = [x: number, y: number, width: number, height: number];

/** File name of the map's MINI render in the assets repo's `planner-maps` folder. */
export function renderFileName(key: PlanMap.MapKey) {
	const { stageId, mode, variant } = PlanMap.parseKey(key)!;

	return `${stageId}-${mode}-MINI${variant === "lowTide" ? "-DOWN" : ""}.png`;
}

/** The map's data file, `null` when it has none yet. */
export function readMapData(key: PlanMap.MapKey): PlanMap.MapData | null {
	const path = mapDataPath(key);
	if (!existsSync(path)) return null;

	return v.parse(
		PlanMap.MAP_DATA_SCHEMA,
		JSON.parse(readFileSync(path, "utf8")),
	);
}

/** Writes the map's data file, points rounded to tenths of a render pixel. */
export function writeMapData(key: PlanMap.MapKey, data: PlanMap.MapData) {
	mkdirSync(MAPS_DIR, { recursive: true });
	const roundedPolygons = (polygons: Point[][]) =>
		polygons.map((polygon) => polygon.map(roundedPoint));
	const rounded: PlanMap.MapData = {
		outline: roundedPolygons(data.outline),
		...(data.zones
			? {
					zones: data.zones.map((zone) => ({
						area: zone.area.map(roundedPoint),
						anchor: [
							...roundedPoint([zone.anchor[0], zone.anchor[1]]),
							Math.round(zone.anchor[2] * 10) / 10,
						] as PlanMap.MapZone["anchor"],
					})),
				}
			: {}),
	};
	writeFileSync(mapDataPath(key), formatJson(rounded));
}

/** Where the map's cutout sits in the render, as the manifest on disk has it, `null` before one is exported. */
export function readCutout(key: PlanMap.MapKey): Box | null {
	const entry = readManifest()[key];
	if (!entry) return null;

	const [x, y, width, height] = entry;
	return { x, y, width, height };
}

/**
 * Cuts the map out of its 1920×1080 MINI render: cropped to the outline's box, transparent
 * outside it, written as `<key>.avif` to {@link CUTOUTS_OUTPUT_DIR} with its box recorded in the
 * cutouts manifest, which it returns. A map without an outline gets no cutout.
 */
export async function exportCutout({
	key,
	render,
	outline,
}: {
	key: PlanMap.MapKey;
	/** The render's PNG file, path or contents. */
	render: string | Buffer;
	outline: Point[][];
}) {
	const crop = cropOf(outline);
	if (!crop) {
		writeCutoutEntry(key, null);
		return null;
	}

	const pixels = await cutoutPixels({
		render,
		outline,
		crop,
		renderSize: MAP_SIZE,
	});
	const image = await sharp(await pixels.png().toBuffer())
		.avif({ quality: CUTOUT_QUALITY })
		.toBuffer();

	mkdirSync(CUTOUTS_OUTPUT_DIR, { recursive: true });
	writeFileSync(join(CUTOUTS_OUTPUT_DIR, `${key}.avif`), image);

	writeCutoutEntry(key, crop);
	return crop;
}

/** The outline's box in whole render pixels, `null` without an outline. */
function cropOf(outline: Point[][]): Box | null {
	const points = outline.flat();
	if (points.length === 0) return null;

	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	const left = Math.max(0, Math.floor(Math.min(...xs)));
	const top = Math.max(0, Math.floor(Math.min(...ys)));
	const right = Math.min(MAP_SIZE.width, Math.ceil(Math.max(...xs)));
	const bottom = Math.min(MAP_SIZE.height, Math.ceil(Math.max(...ys)));
	if (right <= left || bottom <= top) return null;

	return { x: left, y: top, width: right - left, height: bottom - top };
}

function writeCutoutEntry(key: PlanMap.MapKey, crop: Box | null) {
	const manifest = readManifest();
	if (crop) {
		manifest[key] = [crop.x, crop.y, crop.width, crop.height];
	} else {
		delete manifest[key];
	}

	const ordered = Object.fromEntries(
		PlanMap.allKeys().flatMap((mapKey) =>
			manifest[mapKey] ? [[mapKey, manifest[mapKey]]] : [],
		),
	);
	writeFileSync(CUTOUTS_MANIFEST_PATH, formatJson(ordered));
}

function readManifest(): Partial<Record<string, CutoutEntry>> {
	return existsSync(CUTOUTS_MANIFEST_PATH)
		? JSON.parse(readFileSync(CUTOUTS_MANIFEST_PATH, "utf8"))
		: {};
}

function mapDataPath(key: PlanMap.MapKey) {
	return join(MAPS_DIR, `${key}.json`);
}

function roundedPoint([x, y]: Point): Point {
	return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

/** JSON indented with tabs, arrays of numbers kept on one line where they fit, as Biome formats it. */
function formatJson(value: unknown) {
	const indented = JSON.stringify(value, null, "\t");
	const collapsed = indented.replace(
		/^(\t*)(.*)\[\n((?:\t*-?[\d.e+-]+,?\n)+)\t*\]/gm,
		(match, indent: string, prefix: string, numbers: string) => {
			const oneLine = `${indent}${prefix}[${numbers
				.split("\n")
				.map((line) => line.trim())
				.filter(Boolean)
				.join(" ")}]`;
			return oneLine.replace(/\t/g, "  ").length <= JSON_LINE_WIDTH
				? oneLine
				: match;
		},
	);
	return `${collapsed}\n`;
}
