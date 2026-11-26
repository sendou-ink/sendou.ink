// The Splat Zones, drawn over the ink so they always show: each zone's
// dotted hatching, taken from the map image, and its anchor icon (a copy of
// the render's, `../zone-anchor.png`). A neutral zone keeps the render's
// colours, a zone a team controls takes the team's colour. During a tab
// switch a zone changing hands fades from one look to the other. Plain Konva
// and DOM, no React.

import Konva from "konva";
import * as R from "remeda";
import type { PlanDocument, Point } from "../core/PlanDocument";
import * as PlanGeometry from "../core/PlanGeometry";
import type * as PlanMap from "../core/PlanMap";
import anchorUrl from "../zone-anchor.png";
import type { BoardView } from "./BoardView";

/** Below this colourfulness (max − min of RGB) a pixel is the floor between the hatching's dots, above the second a dot. */
const HATCHING_CHROMA = { from: 25, to: 60 } as const;
/** Radius in render pixels over which a dot's surroundings are averaged, about the dots' spacing. */
const DOT_SURROUNDINGS = 3;
/** A pixel this much lighter than its surroundings is wholly a dot; one as light as them counts {@link DOT_LIGHTNESS_BIAS}. */
const DOT_LIGHTNESS_STEP = 20;
const DOT_LIGHTNESS_BIAS = 0.7;
/** The hatching reaches a little past the zone's traced area, in render pixels. */
const HATCHING_MARGIN = 4;

/** A click this close to a zone's anchor icon, as a share of the icon's height, is on the zone, for zones that barely show. */
const ANCHOR_HIT_RADIUS = 0.4;

/** See {@link create}. */
export interface ZoneLayer {
	/** The map image and where it sits in the render, once loaded. */
	setMapImage: (
		key: PlanMap.MapKey,
		image: HTMLImageElement,
		box: { x: number; y: number },
	) => void;
	/** The zones of the map, none outside Splat Zones. */
	setZones: (key: PlanMap.MapKey, zones: PlanMap.MapZone[]) => void;
	/** Shows or hides the zones, e.g. hidden with the map until the user picked one. */
	setShown: (shown: boolean) => void;
	/** The id of the zone at a map point (on its area or its anchor icon), `null` when there is none, they are hidden or the mode isn't Splat Zones. */
	zoneAt: (point: Point) => string | null;
	/** Settles once the anchor icon has loaded, or failed to. */
	ready: Promise<void>;
	destroy: () => void;
}

/** A zone's hatching cut out of the map image, transparent elsewhere, and where it goes. */
interface Hatching {
	canvas: HTMLCanvasElement;
	x: number;
	y: number;
	/** The same in one colour, by colour. */
	tinted: Map<string, HTMLCanvasElement>;
}

/** Adds the zones to `parent`, a layer over the ink. */
export function create({
	parent,
	view,
}: {
	parent: Konva.Layer;
	view: BoardView;
}): ZoneLayer {
	let zones: { key: PlanMap.MapKey; zones: PlanMap.MapZone[] } | null = null;
	let mapImage: {
		key: PlanMap.MapKey;
		image: HTMLImageElement;
		box: { x: number; y: number };
	} | null = null;
	let hatchings: Hatching[] | null = null;
	let isShown = true;

	const anchor = new window.Image();
	const tintedAnchors = new Map<string, HTMLCanvasElement>();
	const ready = new Promise<void>((resolve) => {
		anchor.onload = () => {
			parent.batchDraw();
			resolve();
		};
		anchor.onerror = () => resolve();
	});
	anchor.src = anchorUrl;

	const shownZones = () => {
		const { objective } = view.getDocument();
		if (!isShown || objective.mode !== "SZ" || !zones) return [];
		if (mapImage && mapImage.key !== zones.key) return [];

		return zones.zones;
	};

	const hatchingsNow = () => {
		if (!hatchings && zones && mapImage?.key === zones.key) {
			hatchings = zones.zones.map((zone) =>
				hatchingOf(zone.area, mapImage!.image, mapImage!.box),
			);
		}
		return hatchings;
	};

	/** The zone in the colour of who controls it, `null` for a neutral one. */
	const drawZone = (
		context: Konva.Context,
		index: number,
		zone: PlanMap.MapZone,
		color: string | null,
		alpha: number,
	) => {
		context.save();
		context.globalAlpha = alpha;
		const hatching = hatchingsNow()?.[index];
		if (hatching) {
			context.drawImage(
				color
					? recoloured(hatching.tinted, hatching.canvas, color, "flat")
					: hatching.canvas,
				hatching.x,
				hatching.y,
			);
		}

		if (anchor.complete && anchor.naturalHeight > 0) {
			const [x, y, height] = zone.anchor;
			const width = (anchor.naturalWidth / anchor.naturalHeight) * height;
			context.drawImage(
				color ? recoloured(tintedAnchors, anchor, color, "shaded") : anchor,
				x - width / 2,
				y - height / 2,
				width,
				height,
			);
		}
		context.restore();
	};

	const shape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			const document = view.getDocument();
			const leaving = view.leaving();

			for (const [index, zone] of shownZones().entries()) {
				const color = zoneColor(document, index);
				const leftColor = leaving ? zoneColor(leaving.document, index) : color;
				if (!leaving || leftColor === color) {
					drawZone(context, index, zone, color, 1);
					continue;
				}

				// the look left stays whole under the new one coming in, so the zone never thins out
				drawZone(context, index, zone, leftColor, 1);
				drawZone(context, index, zone, color, leaving.progress);
			}
		},
	});
	parent.add(shape);

	const unsubscribe = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (
				isTabSwitchFrame ||
				document.objective !== previous.objective ||
				document.teams !== previous.teams
			) {
				parent.batchDraw();
			}
		},
	);

	return {
		setMapImage: (key, image, box) => {
			mapImage = { key, image, box };
			hatchings = null;
			parent.batchDraw();
		},
		setZones: (key, next) => {
			zones = { key, zones: next };
			hatchings = null;
			parent.batchDraw();
		},
		setShown: (shown) => {
			isShown = shown;
			parent.batchDraw();
		},
		zoneAt: (point) => {
			const zonesShown = shownZones();
			const onAnchor = zonesShown.findIndex(
				({ anchor: [x, y, height] }) =>
					Math.hypot(point[0] - x, point[1] - y) <= height * ANCHOR_HIT_RADIUS,
			);
			const index =
				onAnchor !== -1
					? onAnchor
					: zonesShown.findIndex((zone) =>
							PlanGeometry.isInPolygon(point, zone.area),
						);
			return index === -1 ? null : String(index);
		},
		ready,
		destroy: () => {
			unsubscribe();
			shape.destroy();
		},
	};
}

/** The colour of the team controlling the zone, `null` for a neutral one or outside Splat Zones. */
function zoneColor(document: PlanDocument, index: number) {
	if (document.objective.mode !== "SZ") return null;

	const owner = document.objective.zones[String(index)];
	return owner === undefined ? null : document.teams[owner].color;
}

/**
 * The zone's hatching: the map image's dots in the zone (or just outside), colourful pixels
 * lighter than their surroundings. Colour alone isn't enough: on Mahi-Mahi Resort at low tide
 * the gaps between the dots are dark blue, not grey.
 */
function hatchingOf(
	area: Point[],
	image: HTMLImageElement,
	imageBox: { x: number; y: number },
): Hatching {
	const xs = area.map(([pointX]) => pointX);
	const ys = area.map(([, pointY]) => pointY);
	const x = Math.floor(Math.min(...xs)) - HATCHING_MARGIN;
	const y = Math.floor(Math.min(...ys)) - HATCHING_MARGIN;
	const width = Math.ceil(Math.max(...xs)) + HATCHING_MARGIN - x;
	const height = Math.ceil(Math.max(...ys)) + HATCHING_MARGIN - y;

	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d", { willReadFrequently: true })!;
	context.drawImage(image, imageBox.x - x, imageBox.y - y);

	const pixels = context.getImageData(0, 0, width, height);
	const { data } = pixels;
	const lightness = Float32Array.from(
		{ length: width * height },
		(_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3,
	);
	const surroundings = boxBlurred(lightness, width, height, DOT_SURROUNDINGS);
	for (let row = 0; row < height; row++) {
		for (let column = 0; column < width; column++) {
			const o = (row * width + column) * 4;
			const chroma =
				Math.max(data[o], data[o + 1], data[o + 2]) -
				Math.min(data[o], data[o + 1], data[o + 2]);
			const point: Point = [x + column + 0.5, y + row + 0.5];
			const i = row * width + column;
			const strength =
				PlanGeometry.isInPolygon(point, area) ||
				PlanGeometry.distanceToPolygon(point, area) <= HATCHING_MARGIN
					? R.clamp(
							(chroma - HATCHING_CHROMA.from) /
								(HATCHING_CHROMA.to - HATCHING_CHROMA.from),
							{ min: 0, max: 1 },
						) *
						R.clamp(
							(lightness[i] - surroundings[i]) / DOT_LIGHTNESS_STEP +
								DOT_LIGHTNESS_BIAS,
							{ min: 0, max: 1 },
						)
					: 0;
			data[o + 3] = Math.round(data[o + 3] * strength);
		}
	}
	context.putImageData(pixels, 0, 0);

	return { canvas, x, y, tinted: new Map() };
}

/**
 * The image in one colour, transparency kept: `flat` all of it, `shaded` keeping its light and
 * dark (white turns the colour, black stays black). Cached by colour.
 */
function recoloured(
	cache: Map<string, HTMLCanvasElement>,
	image: HTMLCanvasElement | HTMLImageElement,
	color: string,
	style: "flat" | "shaded",
) {
	const cached = cache.get(color);
	if (cached) return cached;

	const canvas = document.createElement("canvas");
	canvas.width = image.width;
	canvas.height = image.height;
	const context = canvas.getContext("2d")!;
	context.drawImage(image, 0, 0);
	context.globalCompositeOperation =
		style === "flat" ? "source-in" : "multiply";
	context.fillStyle = color;
	context.fillRect(0, 0, canvas.width, canvas.height);
	if (style === "shaded") {
		context.globalCompositeOperation = "destination-in";
		context.drawImage(image, 0, 0);
	}

	cache.set(color, canvas);
	return canvas;
}

/** The values averaged over a square of `radius` around each, rows then columns, edges clamped. */
function boxBlurred(
	values: Float32Array,
	width: number,
	height: number,
	radius: number,
) {
	const average = (
		source: Float32Array,
		length: number,
		lines: number,
		lineStride: number,
		alongStride: number,
	) => {
		const result = new Float32Array(source.length);
		for (let line = 0; line < lines; line++) {
			for (let along = 0; along < length; along++) {
				let sum = 0;
				for (let offset = -radius; offset <= radius; offset++) {
					const at = Math.min(Math.max(along + offset, 0), length - 1);
					sum += source[line * lineStride + at * alongStride];
				}
				result[line * lineStride + along * alongStride] =
					sum / (2 * radius + 1);
			}
		}
		return result;
	};
	return average(
		average(values, width, height, width, 1),
		height,
		width,
		1,
		width,
	);
}
