/**
 * How a stage's world is drawn onto its 1920×1080 render, and back: the game's own minimap
 * camera, which looks straight down without perspective, the stage turned by `yaw` and tipped
 * back by `tilt` so that walls show their near side. World positions are the game's, in its
 * units with y up; a main weapon's range of 10 units is two lines of the test range.
 */

import type { Point } from "./PlanDocument";

/** A position in the stage's world, y being its height. */
export type WorldPoint = [x: number, y: number, z: number];

/** A stage's minimap camera. */
export interface Projection {
	/** Render pixels per world unit. */
	scale: number;
	/** Degrees the stage is turned around its vertical axis. */
	yaw: number;
	/** Degrees the view is tipped back from straight down. */
	tilt: number;
	/** Where the world's origin is drawn. */
	origin: Point;
}

/** Where the world position is drawn on the render. */
export function toRender(projection: Projection, [x, y, z]: WorldPoint): Point {
	const { turnedX, turnedZ } = turned(projection, x, z);
	const tilt = radians(projection.tilt);

	return [
		projection.origin[0] + projection.scale * turnedX,
		projection.origin[1] +
			projection.scale * (turnedZ * Math.cos(tilt) - y * Math.sin(tilt)),
	];
}

/** How near the world position is to the viewer, in world units: of two positions drawn on the same spot the one with more depth hides the other. */
export function depthOf(projection: Projection, [x, y, z]: WorldPoint) {
	const { turnedZ } = turned(projection, x, z);
	const tilt = radians(projection.tilt);

	return y * Math.cos(tilt) + turnedZ * Math.sin(tilt);
}

/**
 * The world position drawn at the render point that is `height` up. What the map build goes by.
 * @internal
 */
export function toWorld(
	projection: Projection,
	[renderX, renderY]: Point,
	height: number,
): WorldPoint {
	const tilt = radians(projection.tilt);
	const yaw = radians(projection.yaw);
	const turnedX = (renderX - projection.origin[0]) / projection.scale;
	const turnedZ =
		((renderY - projection.origin[1]) / projection.scale +
			height * Math.sin(tilt)) /
		Math.cos(tilt);

	return [
		turnedX * Math.cos(yaw) - turnedZ * Math.sin(yaw),
		height,
		turnedX * Math.sin(yaw) + turnedZ * Math.cos(yaw),
	];
}

function turned(projection: Projection, x: number, z: number) {
	const yaw = radians(projection.yaw);

	return {
		turnedX: x * Math.cos(yaw) + z * Math.sin(yaw),
		turnedZ: -x * Math.sin(yaw) + z * Math.cos(yaw),
	};
}

function radians(degrees: number) {
	return (degrees * Math.PI) / 180;
}
