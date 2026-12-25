/**
 * The Splat Zones, drawn over the ink so they always show: each zone's
 * dotted hatching (an image of its own per zone, made with the map's) and its
 * anchor icon (`../zone-anchor.png`, the game's). A neutral zone is hatched
 * in the game's neutral colour, a zone a team controls in the team's colour
 * with its anchor shaded in it. During a tab switch a zone changing hands
 * fades from one look to the other. Plain Konva and DOM, no Solid.
 */

import type { PlanDocument, Point } from "../core/PlanDocument";
import * as PlanGeometry from "../core/PlanGeometry";
import type * as PlanMap from "../core/PlanMap";
import { plannerZoneHatchingUrl } from "../plans-urls";
import anchorUrl from "../zone-anchor.png";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";

/** The hatching of a zone nobody controls: the neutral colour of the game's captures. */
const NEUTRAL_COLOR = "#c44abe";

/** A click this close to a zone's anchor icon, as a share of the icon's height, is on the zone, for zones that barely show. */
const ANCHOR_HIT_RADIUS = 0.4;

/** See {@link create}. */
export interface ZoneLayer {
	/**
	 * The zones of the map, none outside Splat Zones. With `loadedHatchings`, each zone's hatching
	 * image already loaded (`null` for none), the zones are there at once instead of once theirs load.
	 */
	setZones: (
		key: PlanMap.MapKey,
		zones: PlanMap.MapZone[],
		loadedHatchings?: Array<HTMLImageElement | null>,
	) => void;
	/** Shows or hides the zones, e.g. hidden with the map until the user picked one. */
	setShown: (shown: boolean) => void;
	/** The id of the zone at a map point (on its area or its anchor icon), `null` when there is none, they are hidden or the mode isn't Splat Zones. */
	zoneAt: (point: Point) => string | null;
	/** The areas of the zones by id, none while they are hidden or the mode isn't Splat Zones. */
	areas: () => Point[][];
	/** Settles once the anchor icon and the hatching of the zones set have loaded, or failed to. */
	ready: () => Promise<void>;
	destroy: () => void;
}

/** A zone's hatching image, white where the hatching is, and the same in one colour, by colour. */
interface Hatching {
	image: HTMLImageElement;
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
	let zones: PlanMap.MapZone[] = [];
	/** Per zone, `null` for one that shows no hatching. */
	let hatchings: Array<Hatching | null> = [];
	let hatchingsLoaded = Promise.resolve();
	let isShown = true;

	const anchor = new window.Image();
	const tintedAnchors = new Map<string, HTMLCanvasElement>();
	const anchorLoaded = loaded(anchor, anchorUrl, () => parent.batchDraw());

	const shownZones = () => {
		const { objective } = view.getDocument();
		return isShown && objective.mode === "SZ" ? zones : [];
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
		const hatching = hatchings[index];
		if (hatching && zone.hatching && isDrawable(hatching.image)) {
			const [x, y, width, height] = zone.hatching;
			context.drawImage(
				recoloured(
					hatching.tinted,
					hatching.image,
					color ?? NEUTRAL_COLOR,
					"flat",
				),
				x,
				y,
				width,
				height,
			);
		}

		if (isDrawable(anchor)) {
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
		setZones: (key, next, loadedHatchings) => {
			zones = next;
			const loading: Array<Promise<void>> = [];
			hatchings = next.map((zone, index) => {
				if (!zone.hatching) return null;

				const ready = loadedHatchings?.[index];
				if (ready) return { image: ready, tinted: new Map() };

				const image = new window.Image();
				image.crossOrigin = "anonymous";
				loading.push(
					loaded(image, plannerZoneHatchingUrl(key, index), () =>
						parent.batchDraw(),
					),
				);
				return { image, tinted: new Map() };
			});
			hatchingsLoaded = Promise.all(loading).then(() => {});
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
		areas: () => shownZones().map((zone) => zone.area),
		ready: async () => {
			await anchorLoaded;
			await hatchingsLoaded;
		},
		destroy: () => {
			unsubscribe();
			shape.destroy();
		},
	};
}

/** Loads the image, settling once it has loaded (after `onLoad`) or failed to. */
function loaded(image: HTMLImageElement, url: string, onLoad: () => void) {
	return new Promise<void>((resolve) => {
		image.onload = () => {
			onLoad();
			resolve();
		};
		image.onerror = () => resolve();
		image.src = url;
	});
}

function isDrawable(image: HTMLImageElement) {
	return image.complete && image.naturalHeight > 0;
}

/** The colour of the team controlling the zone, `null` for a neutral one or outside Splat Zones. */
function zoneColor(document: PlanDocument, index: number) {
	if (document.objective.mode !== "SZ") return null;

	const owner = document.objective.zones[String(index)];
	return owner === undefined ? null : document.teams[owner].color;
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
