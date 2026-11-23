// The maps, i.e. each stage played in each mode (and Mahi-Mahi Resort at low
// tide), and where each map's cutout image sits in the 1920×1080 render that
// plans are drawn on: `../map-cutouts.json`, written by the export script
// with the images, small enough to be at hand before any image has loaded.
// Each map's outline, the shape the cutout is cut along, is in `../maps/`,
// detected from the render by the scripts in scripts/map-planner/ and loaded
// only for the map shown.

import * as v from "valibot";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds, stagesObj } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import cutouts from "../map-cutouts.json";
import {
	MAP_SIZE,
	MAP_VARIANTS,
	type MapVariant,
	type PlanDocument,
} from "./PlanDocument";
import type { Box } from "./PlanGeometry";

/** The whole render, the bounds of a map without a cutout. */
const RENDER_BOX: Box = {
	x: 0,
	y: 0,
	width: MAP_SIZE.width,
	height: MAP_SIZE.height,
};

const VARIANT_KEY_SUFFIXES: Record<MapVariant, string> = {
	lowTide: "low-tide",
};

/** Identifies a map, e.g. `0-SZ` or `7-TC-low-tide`, also the name of its files. */
export type MapKey =
	| `${StageId}-${ModeShort}`
	| `${StageId}-${ModeShort}-${(typeof VARIANT_KEY_SUFFIXES)[MapVariant]}`;

const pointSchema = v.tuple([v.number(), v.number()]);
const polygonSchema = v.pipe(v.array(pointSchema), v.minLength(3));

/** The JSON file of a map in `../maps/`. Positions are in render pixels. */
export const MAP_DATA_SCHEMA = v.strictObject({
	/** The map's area. Polygons drawn even-odd, so one inside another is a hole. */
	outline: v.array(polygonSchema),
	/** Splat Zones maps only, from left to right. A zone's id is its index. */
	zones: v.optional(
		v.array(
			v.strictObject({
				area: polygonSchema,
				/** The render's anchor icon on the zone: its centre and height. */
				anchor: v.tuple([v.number(), v.number(), v.number()]),
			}),
		),
	),
});

/** See {@link MAP_DATA_SCHEMA}. */
export type MapData = v.InferOutput<typeof MAP_DATA_SCHEMA>;

/** A Splat Zone of a map, see {@link MAP_DATA_SCHEMA}. */
export type MapZone = NonNullable<MapData["zones"]>[number];

const mapDataFiles = import.meta.glob<unknown>("../maps/*.json", {
	import: "default",
});

/** What makes a map, see {@link keyOf}. */
interface MapOf {
	stageId: StageId;
	mode: ModeShort;
	/** Left out for the stage's standard layout. */
	variant?: MapVariant;
}

/** The map a stage, mode and layout variant make. */
export function keyOf({ stageId, mode, variant }: MapOf): MapKey {
	return variant
		? `${stageId}-${mode}-${VARIANT_KEY_SUFFIXES[variant]}`
		: `${stageId}-${mode}`;
}

/** The map a plan is on. */
export function keyOfPlan(
	document: Pick<PlanDocument, "stageId" | "variant" | "objective">,
): MapKey {
	return keyOf({
		stageId: document.stageId,
		mode: document.objective.mode,
		variant: document.variant,
	});
}

/** Stage, mode and variant of a key, `null` for anything that isn't one. */
export function parseKey(key: string): MapOf | null {
	return mapsByKey().get(key as MapKey) ?? null;
}

/** Every map there is: each stage in each mode, plus its layout variants. */
export function allKeys(): MapKey[] {
	return [...mapsByKey().keys()];
}

/** The layout variants a stage has besides its standard one. */
export function variantsOfStage(stageId: StageId): MapVariant[] {
	return stageId === stagesObj.MAHI_MAHI_RESORT ? [...MAP_VARIANTS] : [];
}

/** The map's data file, loaded only when asked for. `null` for a map without one. */
export async function loadData(key: MapKey): Promise<MapData | null> {
	const load = mapDataFiles[`../maps/${key}.json`];
	if (!load) return null;

	return v.parse(MAP_DATA_SCHEMA, await load());
}

/** Where the map's cutout image sits in the render, its size being the image's. `null` before one is exported. */
export function cutoutOf(key: MapKey): Box | null {
	const box = (cutouts as Partial<Record<string, number[]>>)[key];
	if (!box) return null;

	const [x, y, width, height] = box;
	return { x, y, width, height };
}

/**
 * The map's part of the render: the box around the cutouts of every mode of its stage layout,
 * which differ by a few pieces (e.g. MakoMart's Rainmaker platforms). Shared by the modes, so a
 * mode change keeps everything placed on the map inside it. The whole render without cutouts yet.
 */
export function boundsOf(key: MapKey): Box {
	const { stageId, variant } = parseKey(key)!;
	const boxes = modesShort.flatMap((mode) => {
		const box = cutoutOf(keyOf({ stageId, mode, variant }));
		return box ? [box] : [];
	});
	if (boxes.length === 0) return RENDER_BOX;

	const left = Math.min(...boxes.map((box) => box.x));
	const top = Math.min(...boxes.map((box) => box.y));
	const right = Math.max(...boxes.map((box) => box.x + box.width));
	const bottom = Math.max(...boxes.map((box) => box.y + box.height));
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The part of the render the plan's map covers, see {@link boundsOf}. */
export function boundsOfPlan(
	document: Pick<PlanDocument, "stageId" | "variant" | "objective">,
): Box {
	return boundsOf(keyOfPlan(document));
}

let cachedMapsByKey: Map<string, MapOf> | null = null;
function mapsByKey() {
	if (!cachedMapsByKey) {
		cachedMapsByKey = new Map();
		for (const stageId of stageIds) {
			for (const variant of [undefined, ...variantsOfStage(stageId)]) {
				for (const mode of modesShort) {
					cachedMapsByKey.set(
						keyOf({ stageId, mode, variant }),
						variant ? { stageId, mode, variant } : { stageId, mode },
					);
				}
			}
		}
	}
	return cachedMapsByKey as Map<MapKey, MapOf>;
}
