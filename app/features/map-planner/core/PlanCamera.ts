/**
 * What part of the map the viewport shows. Never past the map's edges (its
 * cutout's box in the render): at the smallest zoom the whole map fits, an
 * axis shorter than the viewport is centered and a longer one can't scroll
 * past the map. Framework-free.
 */
import type { Point } from "./PlanDocument";
import type { Box } from "./PlanGeometry";

/**
 * How far in the camera zooms, relative to fitting the whole map.
 * @internal
 */
export const MAX_ZOOM = 4;

/** How far inside the fitted view's edges drawings are kept, in map coordinates: more than half the widest stroke, so a line or an arrow's head drawn at the edge isn't cut off. */
const DRAWING_AREA_INSET = 10;

/** Screen point = map point × `scale` + (`x`, `y`). */
export interface Camera {
	scale: number;
	x: number;
	y: number;
}

/** Size of the area the map is drawn in, in screen pixels, and where the map is in map coordinates. */
export interface Viewport {
	width: number;
	height: number;
	/** The map's part of the render, see `PlanMap.boundsOf`. */
	bounds: Box;
}

/** The whole map centered in the viewport, the smallest zoom there is. */
export function fit(viewport: Viewport): Camera {
	return clamp({ scale: fitScale(viewport), x: 0, y: 0 }, viewport);
}

/**
 * Where drawings are kept: everything the viewport can show at any zoom and pan, which is what
 * the fitted view shows (the map and the margins left around it to center it), a little inside
 * its edges. The map's bounds while the viewport has no size yet.
 */
export function drawingArea(viewport: Viewport): Box {
	if (viewport.width <= 0 || viewport.height <= 0) return viewport.bounds;

	const camera = fit(viewport);
	return {
		x: -camera.x / camera.scale + DRAWING_AREA_INSET,
		y: -camera.y / camera.scale + DRAWING_AREA_INSET,
		width: viewport.width / camera.scale - DRAWING_AREA_INSET * 2,
		height: viewport.height / camera.scale - DRAWING_AREA_INSET * 2,
	};
}

/** The camera moved and zoomed back inside the map's edges and the zoom limits. */
export function clamp(camera: Camera, viewport: Viewport): Camera {
	const scale = clampScale(camera.scale, viewport);

	const { bounds } = viewport;

	return {
		scale,
		x: clampAxis(camera.x, bounds.x, bounds.width, scale, viewport.width),
		y: clampAxis(camera.y, bounds.y, bounds.height, scale, viewport.height),
	};
}

/** Zooms by `factor` keeping the map point under the screen point `anchor` in place. */
export function zoomAt(
	camera: Camera,
	viewport: Viewport,
	anchor: Point,
	factor: number,
): Camera {
	const [anchorX, anchorY] = anchor;
	const [mapX, mapY] = toMap(camera, anchor);
	const scale = clampScale(camera.scale * factor, viewport);

	return clamp(
		{ scale, x: anchorX - mapX * scale, y: anchorY - mapY * scale },
		viewport,
	);
}

/** Moves the view by screen pixels, the map following the pointer. */
export function panBy(
	camera: Camera,
	viewport: Viewport,
	[deltaX, deltaY]: Point,
): Camera {
	return clamp(
		{ ...camera, x: camera.x + deltaX, y: camera.y + deltaY },
		viewport,
	);
}

/** The camera moved to show `point` in the middle of the viewport, as far as the map's edges allow. */
export function centerOn(
	camera: Camera,
	viewport: Viewport,
	[mapX, mapY]: Point,
): Camera {
	return clamp(
		{
			...camera,
			x: viewport.width / 2 - mapX * camera.scale,
			y: viewport.height / 2 - mapY * camera.scale,
		},
		viewport,
	);
}

/** Whether the camera shows the whole map, i.e. is at the smallest zoom. */
export function isFitted(camera: Camera, viewport: Viewport) {
	return camera.scale <= fitScale(viewport) + Number.EPSILON;
}

/** The map point under a screen point. */
export function toMap(camera: Camera, [screenX, screenY]: Point): Point {
	return [
		(screenX - camera.x) / camera.scale,
		(screenY - camera.y) / camera.scale,
	];
}

function clampScale(scale: number, viewport: Viewport) {
	const minScale = fitScale(viewport);

	return Math.min(Math.max(scale, minScale), minScale * MAX_ZOOM);
}

function fitScale(viewport: Viewport) {
	return Math.min(
		viewport.width / viewport.bounds.width,
		viewport.height / viewport.bounds.height,
	);
}

function clampAxis(
	offset: number,
	mapStart: number,
	mapLength: number,
	scale: number,
	viewportLength: number,
) {
	/** The offset putting the map's start at the viewport's. */
	const startOffset = 0 - mapStart * scale;
	const length = mapLength * scale;
	if (length <= viewportLength) {
		return startOffset + (viewportLength - length) / 2;
	}

	return Math.min(
		startOffset,
		Math.max(startOffset + viewportLength - length, offset),
	);
}
