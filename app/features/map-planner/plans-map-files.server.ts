/**
 * Reads and writes the map planner's map files: each map's data, the cutouts
 * manifest, the cutout settings and the callouts in the checkout, the images
 * in the assets checkout (served from the CDN, see `plannerImageUrl`).
 * Development only, for the map tool's page
 * and the map scripts; paths are relative to the checkout, where they run.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import sharp from "sharp";
import * as v from "valibot";
import type { StageId } from "~/modules/in-game-lists/types";
import * as MapContours from "./core/MapContours";
import * as MapCutout from "./core/MapCutout";
import * as PlanCallouts from "./core/PlanCallouts";
import type { Point } from "./core/PlanDocument";
import type { Box } from "./core/PlanGeometry";
import * as PlanMap from "./core/PlanMap";

const FEATURE_DIR = resolve("app/features/map-planner");
const MAPS_DIR = join(FEATURE_DIR, "maps");
const CALLOUTS_DIR = join(FEATURE_DIR, "callouts");
const CUTOUTS_MANIFEST_PATH = join(FEATURE_DIR, "map-cutouts.json");
const CUTOUT_SETTINGS_PATH = join(FEATURE_DIR, "map-cutout-settings.json");
/** The planner's folder of the sibling assets checkout, `PLANNER_ASSETS_DIR` overriding it. */
const IMAGES_DIR =
	process.env.PLANNER_ASSETS_DIR ?? resolve("../assets/assets/planner");
/** AVIF quality of the cutouts, the renders being soft already. */
const CUTOUT_QUALITY = 70;
/** How far the stored outline may stray from the cutout's edge, in render pixels. */
const OUTLINE_TOLERANCE = 0.75;
/** Line width Biome formats JSON to, so the files written stay as Biome leaves them. */
const JSON_LINE_WIDTH = 80;

type CutoutEntry = [x: number, y: number, width: number, height: number];

const cutoutSettingsFileSchema = v.record(
	v.string(),
	MapCutout.STORED_SETTINGS_SCHEMA,
);

/** The map's data file, `null` when it has none yet. */
function readMapData(key: PlanMap.MapKey): PlanMap.MapData | null {
	const path = join(MAPS_DIR, `${key}.json`);
	if (!existsSync(path)) return null;

	return v.parse(
		PlanMap.MAP_DATA_SCHEMA,
		JSON.parse(readFileSync(path, "utf8")),
	);
}

/** Writes the map's data file, points rounded to tenths of a render pixel. World positions are kept as given. */
function writeMapData(key: PlanMap.MapKey, data: PlanMap.MapData) {
	mkdirSync(MAPS_DIR, { recursive: true });
	const rounded: PlanMap.MapData = {
		...data,
		outline: data.outline.map((polygon) => polygon.map(roundedPoint)),
		...(data.zones
			? {
					zones: data.zones.map((zone) => ({
						...zone,
						area: zone.area.map(roundedPoint),
						anchor: [
							...roundedPoint([zone.anchor[0], zone.anchor[1]]),
							Math.round(zone.anchor[2] * 10) / 10,
						] as PlanMap.MapZone["anchor"],
					})),
				}
			: {}),
	};
	writeFileSync(join(MAPS_DIR, `${key}.json`), formatJson(rounded));
}

/** How the map is cut out of its render: the defaults with what the settings file says of it. */
export function readCutoutSettings(key: PlanMap.MapKey): MapCutout.Settings {
	return MapCutout.settingsOf(readCutoutSettingsFile()[key]);
}

/**
 * Cuts the map out of its 1920×1080 MINI render with the settings and writes everything that
 * follows from them: the settings themselves, the cutout as `cutouts/<key>.avif` (see
 * {@link writePlannerImage}, cropped to the map), its box in the cutouts manifest and its outline in the map's data file.
 * Returns the box, `null` when the settings leave nothing of the render.
 */
export async function exportCutout({
	key,
	render,
	settings,
}: {
	key: PlanMap.MapKey;
	/** The render's PNG file, path or contents. */
	render: string | Buffer;
	settings: MapCutout.Settings;
}): Promise<Box | null> {
	const { data, info } = await sharp(render)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const cutout = MapCutout.cut(
		new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
		info.width,
		info.height,
		settings,
	);
	writeCutoutSettings(key, settings);
	if (!cutout.box) {
		writeCutoutEntry(key, null);
		return null;
	}

	const image = await sharp(
		Buffer.from(
			cutout.pixels.buffer,
			cutout.pixels.byteOffset,
			cutout.pixels.length,
		),
		{ raw: { width: info.width, height: info.height, channels: 4 } },
	)
		.extract({
			left: cutout.box.x,
			top: cutout.box.y,
			width: cutout.box.width,
			height: cutout.box.height,
		})
		.avif({ quality: CUTOUT_QUALITY })
		.toBuffer();
	writePlannerImage(`cutouts/${key}.avif`, image);
	writeCutoutEntry(key, cutout.box);

	writeMapData(key, {
		...readMapData(key),
		outline: outlineOf(cutout.mask, info.width, info.height),
	});
	return cutout.box;
}

/** Writes one of the planner's images into the assets checkout, `name` being its path under the planner's folder (e.g. `cutouts/0-SZ.avif`). */
export function writePlannerImage(name: string, image: Buffer) {
	const path = join(IMAGES_DIR, name);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, image);
}

/** The stage's callouts, none for a stage without a file. */
export function readCallouts(stageId: StageId): PlanCallouts.Callout[] {
	const path = join(CALLOUTS_DIR, `${stageId}.json`);
	if (!existsSync(path)) return [];

	return v.parse(
		PlanCallouts.CALLOUTS_SCHEMA,
		JSON.parse(readFileSync(path, "utf8")),
	);
}

/** Writes the stage's callouts file, positions rounded to whole render pixels. */
export function writeCallouts(
	stageId: StageId,
	callouts: PlanCallouts.Callout[],
) {
	mkdirSync(CALLOUTS_DIR, { recursive: true });
	const rounded = callouts.map((callout) => ({
		text: callout.text,
		at: [Math.round(callout.at[0]), Math.round(callout.at[1])],
		...(callout.modes ? { modes: callout.modes } : {}),
	}));
	writeFileSync(join(CALLOUTS_DIR, `${stageId}.json`), formatJson(rounded));
}

/** The lines around the mask's pixels, holes included, as few points as the tolerance allows. */
function outlineOf(mask: Uint8Array, width: number, height: number) {
	return MapContours.isoContours(Float32Array.from(mask), width, height, 0.5)
		.map((loop) => MapContours.simplifyClosed(loop, OUTLINE_TOLERANCE))
		.filter((polygon) => polygon.length >= 3);
}

function readCutoutSettingsFile() {
	return existsSync(CUTOUT_SETTINGS_PATH)
		? v.parse(
				cutoutSettingsFileSchema,
				JSON.parse(readFileSync(CUTOUT_SETTINGS_PATH, "utf8")),
			)
		: {};
}

function writeCutoutSettings(
	key: PlanMap.MapKey,
	settings: MapCutout.Settings,
) {
	const file = readCutoutSettingsFile();
	const stored = MapCutout.storedOf(settings);
	if (stored) {
		file[key] = stored;
	} else {
		delete file[key];
	}

	writeFileSync(CUTOUT_SETTINGS_PATH, formatJson(inMapOrder(file)));
}

/** Sets where the map's image sits in the render, `null` for a map without one. */
function writeCutoutEntry(key: PlanMap.MapKey, box: Box | null) {
	const manifest: Partial<Record<string, CutoutEntry>> = existsSync(
		CUTOUTS_MANIFEST_PATH,
	)
		? JSON.parse(readFileSync(CUTOUTS_MANIFEST_PATH, "utf8"))
		: {};
	if (box) {
		manifest[key] = [box.x, box.y, box.width, box.height];
	} else {
		delete manifest[key];
	}

	writeFileSync(CUTOUTS_MANIFEST_PATH, formatJson(inMapOrder(manifest)));
}

function inMapOrder<T>(byKey: Partial<Record<string, T>>) {
	return Object.fromEntries(
		PlanMap.allKeys().flatMap((key) =>
			byKey[key] === undefined ? [] : [[key, byKey[key]]],
		),
	);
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
