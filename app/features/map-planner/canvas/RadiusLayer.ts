/**
 * How far the players reach, in the team's colour, as `PlanReach` lays it
 * out: range circles around a living player's token when their radius is
 * shown, around a thrown sub along with its owner's, dotted lines to where a
 * special is thrown or aimed and what a special does there.
 * Plain Konva, no Solid.
 */

import type { Point } from "../core/PlanDocument";
import * as PlanReach from "../core/PlanReach";
import type { BoardView } from "./BoardView";
import * as Color from "./Color";
import * as Konva from "./Konva";

const FILL_ALPHA = { reach: 0.16, blast: 0.08 };
const STROKE_ALPHA = 0.85;
/** Stroke width and dashes in screen pixels, whatever the zoom. */
const STROKE_WIDTH = 2;
const BLAST_DASH = [7, 5];
/** Dots of a line to a special's target, a zero length dash drawn as a dot by the round cap. */
const DOTTED_LINE = { width: 3, dash: [0, 7] };
/** How far an arc bends out sideways, against its length. */
const ARC_BEND = 0.18;
/** Width in screen pixels of a moving wall, at where it starts and where it stops. */
const WALL_WIDTH = 4;

/** See {@link create}. */
export interface RadiusLayer {
	destroy: () => void;
}

/** Adds the range shapes to `parent`, following the view's board. */
export function create({
	parent,
	view,
}: {
	parent: Konva.Container;
	view: BoardView;
}): RadiusLayer {
	let shapes: PlanReach.TeamShape[] = [];
	const node = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			const scale = node.getAbsoluteScale().x;
			for (const shape of shapes) draw(context._context, shape, scale);
		},
	});
	parent.add(node);

	const render = () => {
		shapes = PlanReach.shapesOf(view.getDocument());
		node.getLayer()?.batchDraw();
	};

	const unsubscribe = view.subscribe(({ document, previous }) => {
		if (
			document.slots !== previous.slots ||
			document.markers !== previous.markers ||
			document.teams !== previous.teams ||
			document.stageId !== previous.stageId ||
			document.variant !== previous.variant ||
			document.objective.mode !== previous.objective.mode
		) {
			render();
		}
	});
	render();

	return {
		destroy: () => {
			unsubscribe();
			node.destroy();
		},
	};
}

function draw(
	context: CanvasRenderingContext2D,
	shape: PlanReach.TeamShape,
	scale: number,
) {
	const stroke = Color.withAlpha(shape.color, STROKE_ALPHA);
	context.lineWidth = STROKE_WIDTH / scale;
	context.lineCap = "butt";
	context.setLineDash([]);

	switch (shape.type) {
		case "circle": {
			context.beginPath();
			context.arc(...shape.center, shape.radius, 0, Math.PI * 2);
			context.fillStyle = Color.withAlpha(shape.color, FILL_ALPHA[shape.kind]);
			context.fill();
			context.setLineDash(
				shape.kind === "blast"
					? BLAST_DASH.map((length) => length / scale)
					: [],
			);
			context.strokeStyle = stroke;
			context.stroke();
			return;
		}
		case "ellipse": {
			context.beginPath();
			context.ellipse(
				...shape.center,
				shape.depthRadius,
				shape.sideRadius,
				angleOf(shape.from, shape.center),
				0,
				Math.PI * 2,
			);
			context.fillStyle = Color.withAlpha(shape.color, FILL_ALPHA[shape.kind]);
			context.fill();
			context.setLineDash(
				shape.kind === "blast"
					? BLAST_DASH.map((length) => length / scale)
					: [],
			);
			context.strokeStyle = stroke;
			context.stroke();
			return;
		}
		case "line": {
			context.beginPath();
			context.moveTo(...shape.from);
			if (shape.isArc) {
				context.quadraticCurveTo(
					...arcControl(shape.from, shape.to),
					...shape.to,
				);
			} else {
				context.lineTo(...shape.to);
			}
			context.lineWidth = DOTTED_LINE.width / scale;
			context.lineCap = "round";
			context.setLineDash(DOTTED_LINE.dash.map((length) => length / scale));
			context.strokeStyle = stroke;
			context.stroke();
			return;
		}
		case "sweep": {
			const angle = angleOf(shape.from, shape.to);
			context.beginPath();
			context.arc(
				...shape.from,
				shape.radius,
				angle + Math.PI / 2,
				angle + (Math.PI * 3) / 2,
			);
			context.arc(
				...shape.to,
				shape.radius,
				angle - Math.PI / 2,
				angle + Math.PI / 2,
			);
			context.closePath();
			context.fillStyle = Color.withAlpha(shape.color, FILL_ALPHA.reach);
			context.fill();
			context.strokeStyle = stroke;
			context.stroke();
			return;
		}
		case "wall": {
			const [sideX, sideY] = sideways(shape.from, shape.to, shape.halfWidth);
			const corners: Point[] = [
				[shape.from[0] + sideX, shape.from[1] + sideY],
				[shape.to[0] + sideX, shape.to[1] + sideY],
				[shape.to[0] - sideX, shape.to[1] - sideY],
				[shape.from[0] - sideX, shape.from[1] - sideY],
			];
			context.beginPath();
			context.moveTo(...corners[0]);
			for (const corner of corners.slice(1)) context.lineTo(...corner);
			context.closePath();
			context.fillStyle = Color.withAlpha(shape.color, FILL_ALPHA.blast);
			context.fill();
			context.setLineDash(BLAST_DASH.map((length) => length / scale));
			context.strokeStyle = stroke;
			context.stroke();

			context.setLineDash([]);
			context.lineWidth = WALL_WIDTH / scale;
			context.lineCap = "round";
			for (const [start, end] of [
				[corners[0], corners[3]],
				[corners[1], corners[2]],
			]) {
				context.beginPath();
				context.moveTo(...start);
				context.lineTo(...end);
				context.stroke();
			}
			return;
		}
		case "cone": {
			const angle = angleOf(shape.from, shape.to);
			const [startX, startY] = sideways(
				shape.from,
				shape.to,
				shape.startRadius,
			);
			context.beginPath();
			context.moveTo(shape.from[0] + startX, shape.from[1] + startY);
			context.arc(
				...shape.to,
				shape.endRadius,
				angle - Math.PI / 2,
				angle + Math.PI / 2,
			);
			context.lineTo(shape.from[0] - startX, shape.from[1] - startY);
			context.closePath();
			context.fillStyle = Color.withAlpha(shape.color, FILL_ALPHA.reach);
			context.fill();
			context.strokeStyle = stroke;
			context.stroke();
			return;
		}
	}
}

/** The control point of an arc from `from` to `to`, bent towards the top of the map like a lob seen from above at a slant. */
function arcControl(from: Point, to: Point): Point {
	const [sideX, sideY] = sideways(
		from,
		to,
		Math.hypot(to[0] - from[0], to[1] - from[1]) * ARC_BEND,
	);
	const upwards = sideY < 0 || (sideY === 0 && sideX < 0) ? 1 : -1;

	return [
		(from[0] + to[0]) / 2 + sideX * upwards,
		(from[1] + to[1]) / 2 + sideY * upwards,
	];
}

/** `length` across the direction from `from` to `to`, to its left on the map. */
function sideways(from: Point, to: Point, length: number): Point {
	const angle = angleOf(from, to);

	return [Math.sin(angle) * length, -Math.cos(angle) * length];
}

function angleOf(from: Point, to: Point) {
	return Math.atan2(to[1] - from[1], to[0] - from[0]);
}
