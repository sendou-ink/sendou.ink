/**
 * The maps, i.e. each stage played in each mode (and Mahi-Mahi Resort at low
 * tide), and where each map's cutout image sits in the 1920×1080 render that
 * plans are drawn on: `../map-cutouts.json`, written by the export script
 * with the images, small enough to be at hand before any image has loaded.
 * Each map's outline, the line around its cutout (see MapCutout.ts), is in
 * `../maps/`, written along with the cutout and loaded only for the map shown.
 */
import * as v from "valibot";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds, stagesObj } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import cutouts from "../map-cutouts.json";
import scales from "../map-scales.json";
import { MAP_SIZE, type MapVariant, type PlanDocument } from "./PlanDocument";
import type { Box } from "./PlanGeometry";

/**
 * Render pixels per game distance unit of a map without a data file, as map planner v1 drew its
 * renders: 1127 px wide at 4.4 px per unit.
 */
const FALLBACK_SCALE = (4.4 * MAP_SIZE.width) / 1127;

/** The whole render, the bounds of a map without a cutout. */
const RENDER_BOX: Box = {
	x: 0,
	y: 0,
	width: MAP_SIZE.width,
	height: MAP_SIZE.height,
};

const VARIANT_KEY_SUFFIXES = {
	lowTide: "low-tide",
	bridgesMoved: "bridges-moved",
	midTurn: "mid-turn",
	turned: "turned",
	propellersMoved: "propellers-moved",
	centreLeft: "centre-left",
	centreRight: "centre-right",
} as const satisfies Record<MapVariant, string>;

/** The variants of the stages that have any, in the order a game goes through them, see `MAP_VARIANTS`. */
const STAGE_VARIANTS: Partial<Record<StageId, MapVariant[]>> = {
	[stagesObj.MAHI_MAHI_RESORT]: ["lowTide"],
	[stagesObj.WAHOO_WORLD]: ["bridgesMoved"],
	[stagesObj.MUSEUM_D_ALFONSINO]: ["midTurn", "turned"],
	[stagesObj.MARLIN_AIRPORT]: ["propellersMoved"],
	[stagesObj.BLUEFIN_DEPOT]: ["centreLeft", "centreRight"],
};
/** The modes a variant is of, for the ones that aren't of every mode. */
const VARIANT_MODES: Partial<Record<MapVariant, ModeShort[]>> = {
	centreLeft: ["SZ"],
	centreRight: ["SZ"],
};

/** The key of a blank map: no picture, no data, the whole render. */
const BLANK_MAP_KEY = "blank";

/** Identifies a map, e.g. `0-SZ` or `7-TC-low-tide`, also the name of its files. {@link BLANK_MAP_KEY} for a blank map, which has none. */
export type MapKey =
	| `${StageId}-${ModeShort}`
	| `${StageId}-${ModeShort}-${(typeof VARIANT_KEY_SUFFIXES)[MapVariant]}`
	| typeof BLANK_MAP_KEY;

const pointSchema = v.tuple([v.number(), v.number()]);
const polygonSchema = v.pipe(v.array(pointSchema), v.minLength(3));
const worldPointSchema = v.tuple([v.number(), v.number(), v.number()]);
/** What a map's marks are, see `MapMarks`. */
const MARK_KINDS = [
	"spawn",
	"checkpoint",
	"goal",
	"basket",
	"sponge",
	"bunker",
	"rail",
] as const;
/** One value per team, the team spawning on the left of the render first. */
const perTeam = <TSchema extends v.GenericSchema>(schema: TSchema) =>
	v.tuple([schema, schema]);

/**
 * The JSON file of a map in `../maps/`. Positions are in render pixels, except the ones said to
 * be world positions: those are the game's own, in its units with the height second, and go
 * onto the render through `projection` (see `MapProjection`).
 */
export const MAP_DATA_SCHEMA = v.strictObject({
	/** The map's area. Polygons drawn even-odd, so one inside another is a hole. */
	outline: v.array(polygonSchema),
	/** The game's minimap camera, see `MapProjection`. */
	projection: v.optional(
		v.strictObject({
			scale: v.number(),
			yaw: v.number(),
			tilt: v.number(),
			origin: pointSchema,
		}),
	),
	/** World position where each team starts the game. */
	spawns: v.optional(perTeam(worldPointSchema)),
	/** Tower Control maps only: the tower's way to each team's goal. */
	tower: v.optional(
		perTeam(
			v.strictObject({
				/** World positions the tower rides through, from where it starts to the goal. */
				path: v.array(worldPointSchema),
				/** The checkpoints: the point of `path` each is at and its gauge, which is also what it is worth of the count, see `MapTower`. */
				checkpoints: v.array(
					v.strictObject({ point: v.number(), hp: v.number() }),
				),
			}),
		),
	),
	/** Rainmaker maps only, see `MapRainmaker`. */
	rainmaker: v.optional(
		v.strictObject({
			/** World position the Rainmaker starts at. */
			start: worldPointSchema,
			/** World position of the pedestal each team carries the Rainmaker to. */
			goals: perTeam(worldPointSchema),
			/** World positions of the checkpoints each team has to break one of first. */
			checkpoints: perTeam(v.array(worldPointSchema)),
			/** The areas the game measures the way to the goal through, in the game's order. */
			areas: v.array(
				v.strictObject({
					/** World position of the box's centre, its size along its own axes and the radians it is turned around the vertical axis. */
					at: worldPointSchema,
					size: worldPointSchema,
					yaw: v.number(),
					/** The points a team is led to from here, as indices into `points`. */
					targets: perTeam(v.array(v.number())),
				}),
			),
			/** World positions the way to a goal leads through. */
			points: v.array(worldPointSchema),
			/** The area each point is in, as an index into `areas`, -1 for none. */
			pointAreas: v.array(v.number()),
		}),
	),
	/** Clam Blitz maps only. */
	clams: v.optional(
		v.strictObject({
			/** World position of the basket each team throws its clams into. */
			baskets: perTeam(worldPointSchema),
			/** World positions clams appear at during the game. */
			spawns: v.array(worldPointSchema),
			/** The areas the clams lying around at the start of the game are spread over. */
			initialAreas: v.array(
				v.strictObject({
					at: worldPointSchema,
					size: worldPointSchema,
					yaw: v.number(),
					/** How many times likelier a clam lands here than in an area of weight 1. */
					weight: v.number(),
				}),
			),
		}),
	),
	/**
	 * What stands on the map besides the stage, see `MapMarks`: what the game's minimap shows (the
	 * spawners, the mode's objects) and the sponges, bunkers and ink rails it leaves out. Where each
	 * is (the spawner in the middle of a team's four players, the rest where their actors stand),
	 * whose it is and the radians it is turned around the vertical axis. A team's checkpoints and
	 * baskets are the ones the other team's entries in `rainmaker` and `clams` lead to, in the
	 * same order.
	 */
	marks: v.optional(
		v.array(
			v.strictObject({
				kind: v.picklist(MARK_KINDS),
				/** Whose it is, or on whose side it stands. `null` for nobody's. */
				team: v.nullable(v.picklist([0, 1])),
				at: worldPointSchema,
				yaw: v.number(),
				/** A sponge or a bunker: the solid it is around `at` before the turn by `yaw`, as its outline seen from above (x and z) between its bottom and its top. */
				solid: v.optional(
					v.strictObject({
						outline: polygonSchema,
						bottom: v.number(),
						top: v.number(),
					}),
				),
				/** What of the solid the stage stands in front of and hides, as closed lines in render pixels (even-odd). Left out when nothing does. */
				hidden: v.optional(v.array(polygonSchema)),
				/** An ink rail: the world positions it runs through after `at`, its head. */
				path: v.optional(v.array(worldPointSchema)),
			}),
		),
	),
	/** Splat Zones maps only, from left to right. A zone's id is its index. */
	zones: v.optional(
		v.array(
			v.strictObject({
				area: polygonSchema,
				/** The anchor icon on the zone: its centre and height. */
				anchor: v.tuple([v.number(), v.number(), v.number()]),
				/** Where the zone's hatching image sits in the render (x, y, width, height), left out for a zone that shows none. */
				hatching: v.optional(
					v.tuple([v.number(), v.number(), v.number(), v.number()]),
				),
			}),
		),
	),
});

/** See {@link MAP_DATA_SCHEMA}. */
export type MapData = v.InferOutput<typeof MAP_DATA_SCHEMA>;

/** A mark of a map, see {@link MAP_DATA_SCHEMA}. */
export type MapMark = NonNullable<MapData["marks"]>[number];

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

/** The map a plan is on, {@link BLANK_MAP_KEY} for a blank one. */
export function keyOfPlan(
	document: Pick<PlanDocument, "stageId" | "variant" | "objective">,
): MapKey {
	if (document.stageId === null) return BLANK_MAP_KEY;

	return keyOf({
		stageId: document.stageId,
		mode: document.objective.mode,
		variant: document.variant,
	});
}

/** Stage, mode and variant of a key, `null` for anything that isn't one (a blank map's too). */
export function parseKey(key: string): MapOf | null {
	return mapsByKey().get(key as MapKey) ?? null;
}

/** Every map there is: each stage in each mode, plus its layout variants. The blank map isn't one of them. */
export function allKeys(): MapKey[] {
	return [...mapsByKey().keys()];
}

/** The layout variants a stage has in a mode besides its standard one, none for a blank map (`null`). */
export function variantsOf(
	stageId: StageId | null,
	mode: ModeShort,
): MapVariant[] {
	if (stageId === null) return [];

	return (STAGE_VARIANTS[stageId] ?? []).filter(
		(variant) => VARIANT_MODES[variant]?.includes(mode) ?? true,
	);
}

/** The map's data file, loaded only when asked for. `null` for a map without one. */
export async function loadData(key: MapKey): Promise<MapData | null> {
	const load = mapDataFiles[`../maps/${key}.json`];
	if (!load) return null;

	return v.parse(MAP_DATA_SCHEMA, await load());
}

/**
 * Render pixels per game distance unit on the map, its minimap camera's (`MapProjection`) scale,
 * which differs from map to map. `../map-scales.json` holds them at hand before the map's data
 * file has loaded.
 */
export function scaleOf(key: MapKey): number {
	return (scales as Partial<Record<string, number>>)[key] ?? FALLBACK_SCALE;
}

/** Where the map's cutout image sits in the render, its size being the image's. `null` before one is exported. */
export function cutoutOf(key: MapKey): Box | null {
	const box = (cutouts as Partial<Record<string, number[]>>)[key];
	if (!box) return null;

	const [x, y, width, height] = box;
	return { x, y, width, height };
}

/**
 * The map's part of the render: the box around the cutouts of its stage in every mode and layout
 * variant, which differ by a few pieces (e.g. MakoMart's Rainmaker platforms, Mahi-Mahi Resort's
 * floor at low tide). Shared by them all, so a change of mode or a skip to the stage's next phase
 * keeps everything placed on the map inside it. The whole render without cutouts yet, and for a
 * blank map.
 */
export function boundsOf(key: MapKey): Box {
	const map = parseKey(key);
	if (!map) return RENDER_BOX;

	const { stageId } = map;
	const boxes = modesShort.flatMap((mode) =>
		[undefined, ...variantsOf(stageId, mode)].flatMap((variant) => {
			const box = cutoutOf(keyOf({ stageId, mode, variant }));
			return box ? [box] : [];
		}),
	);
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
			for (const mode of modesShort) {
				for (const variant of [undefined, ...variantsOf(stageId, mode)]) {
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
