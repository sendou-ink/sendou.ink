// The Splat Zones of a map as the map scripts find them: the detection
// (zone-detection.ts) run on the map's SZ MINI render, inside its outline,
// with what is known of the map's zones below, and each zone's anchor icon
// (zone-anchor.ts). A misread is fixed in the detection when it is general,
// here when it is one map's quirk.

import type { Point } from "../../app/features/map-planner/core/PlanDocument";
import type * as PlanMap from "../../app/features/map-planner/core/PlanMap";
import { outlineMask, readRender } from "./map-outlines";
import {
	ANCHOR_TEMPLATE_KEY,
	type AnchorTemplate,
	anchorTemplate,
	findAnchor,
} from "./zone-anchor";
import { detectZones, type ZoneHints } from "./zone-detection";

/** What is known of a map's zones beyond one zone in purple hatching, by map. */
const ZONE_HINTS: Partial<Record<PlanMap.MapKey, ZoneHints>> = {
	// green hatching, a grated walkway across the zone
	"0-SZ": { hue: 87, convex: true },
	// a grated walkway across the zone
	"4-SZ": { convex: true },
	// blue hatching
	"7-SZ-low-tide": { hue: 250 },
	// pillars on the zone's corners
	"10-SZ": { convex: true },
	"12-SZ": { count: 2 },
	"14-SZ": { count: 2, convex: true },
	"15-SZ": { count: 2, convex: true },
	// a grated octagon over the zone's middle
	"18-SZ": { convex: true },
	"23-SZ": { count: 2 },
	// walls along both sides of the anchor
	"24-SZ": { convex: true },
};

/**
 * Zones drawn by hand from the render, for maps whose zones are too hidden to detect, by map.
 * XXX: Undertow Spillway's zones are mostly under platforms, drawn from the hatching that shows
 * (the right one mirrored from the left), check them in game
 */
const DRAWN_ZONES: Partial<Record<PlanMap.MapKey, Point[][]>> = {
	"3-SZ": [
		[
			[851, 550],
			[858, 540],
			[948, 532],
			[952, 558],
			[882, 584],
		],
		[
			[1068, 554],
			[1061, 564],
			[971, 572],
			[967, 546],
			[1037, 520],
		],
	],
};

/** The zones of an SZ map found in its render in `rendersDir`, with their anchors, `null` without a render. */
export async function zonesOf(
	rendersDir: string,
	key: PlanMap.MapKey,
	outline: Point[][],
): Promise<PlanMap.MapZone[] | null> {
	const render = await readRender(rendersDir, key);
	if (!render) return null;

	const areas =
		DRAWN_ZONES[key] ??
		detectZones(render, {
			...ZONE_HINTS[key],
			inside: await outlineMask(outline),
		});
	const template = await zoneAnchorTemplate(rendersDir);

	return areas.map((area) => ({
		area,
		anchor: findAnchor(render, template, area),
	}));
}

let cachedTemplate: AnchorTemplate | null = null;
/** The copy of the anchor icon the anchors are matched with, cut out of a render in `rendersDir`. */
async function zoneAnchorTemplate(rendersDir: string) {
	if (!cachedTemplate) {
		const render = await readRender(rendersDir, ANCHOR_TEMPLATE_KEY);
		if (!render) throw new Error(`No render of ${ANCHOR_TEMPLATE_KEY}`);

		cachedTemplate = anchorTemplate(render);
	}
	return cachedTemplate;
}
