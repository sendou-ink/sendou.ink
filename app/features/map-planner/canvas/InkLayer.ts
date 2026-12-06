/**
 * The plan's map control ink in the team colours, as smooth blobs clipped to
 * the map's outline and kept off the floor ink doesn't stick to, and the
 * brush's outline under the pointer while the ink tool is in hand. During a tab switch the view hands it the ink on its way
 * from one tab's to the other's. Plain Konva, no React.
 */
import Konva from "konva";
import type { InkCell, PlanDocument, Point } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import type * as PlanGeometry from "../core/PlanGeometry";
import * as PlanInk from "../core/PlanInk";
import type { BoardView } from "./BoardView";
import * as Color from "./Color";

const FILL_ALPHA = 0.5;
const EDGE_ALPHA = 0.9;
/** Width in screen pixels, whatever the zoom. */
const EDGE_WIDTH = 2;
/** The same in map pixels, for ink drawn through the map's mask of what it can colour. */
const MASKED_EDGE_WIDTH = 1.5;
/** Width in screen pixels, whatever the zoom. */
const BRUSH_STROKE_WIDTH = 1.5;
const BRUSH_FILL_ALPHA = 0.25;

/** See {@link create}. */
export interface InkLayer {
	/** The map's outline, which the ink is clipped to and can only be painted in. */
	setOutline: (outline: Point[][]) => void;
	/**
	 * The image of what ink can colour on the map (opaque there) and where it sits, `null` for a
	 * map without one: ink then colours everything inside the outline.
	 */
	setInkable: (
		inkable: { image: HTMLImageElement; box: PlanGeometry.Box } | null,
	) => void;
	/** Where ink can be painted, `null` until the map's outline is set. */
	mask: () => PlanInk.InkMask | null;
	/** Shows the brush at a map point, painting `value`, or hides it. */
	showBrush: (center: Point | null, value?: InkCell) => void;
	destroy: () => void;
}

/** Adds the ink to `parent` and the brush to `overlay`, following the view's board. */
export function create({
	parent,
	overlay,
	editor,
	view,
}: {
	parent: Konva.Layer;
	overlay: Konva.Layer;
	editor: PlanEditor;
	view: BoardView;
}): InkLayer {
	let outline: Point[][] | null = null;
	let mask: PlanInk.InkMask | null = null;
	let traced: {
		ink: PlanDocument["ink"];
		outlines: [Point[][], Point[][]];
	} | null = null;
	/** Traced again only when the ink or the mask changed. */
	const outlinesOf = (ink: PlanDocument["ink"]) => {
		if (traced?.ink !== ink) {
			traced = { ink, outlines: PlanInk.outlinesOf(ink, mask) };
		}
		return traced.outlines;
	};

	let inkable: { image: HTMLImageElement; box: PlanGeometry.Box } | null = null;
	/** The ink drawn through the mask, kept until the ink, the colours or the mask change. */
	let masked: {
		ink: PlanDocument["ink"];
		colors: string;
		canvas: HTMLCanvasElement;
	} | null = null;

	const drawInk = (
		context: Konva.Context | CanvasRenderingContext2D,
		document: PlanDocument,
		edgeWidth: number,
	) => {
		for (const [team, polygons] of outlinesOf(document.ink).entries()) {
			if (polygons.length === 0) continue;

			const color = document.teams[team].color;
			context.beginPath();
			for (const polygon of polygons) smoothPath(context, polygon);
			context.fillStyle = Color.withAlpha(color, FILL_ALPHA);
			context.fill("evenodd");
			context.lineWidth = edgeWidth;
			context.lineJoin = "round";
			context.strokeStyle = Color.withAlpha(color, EDGE_ALPHA);
			context.stroke();
		}
	};

	/** The ink at the mask's resolution with what the mask leaves out cut away. */
	const maskedInk = (
		document: PlanDocument,
		{ image, box }: NonNullable<typeof inkable>,
	) => {
		const colors = document.teams.map((team) => team.color).join();
		if (masked?.ink === document.ink && masked.colors === colors) {
			return masked.canvas;
		}

		const canvas = masked?.canvas ?? window.document.createElement("canvas");
		const context = canvas.getContext("2d")!;
		if (
			canvas.width === image.naturalWidth &&
			canvas.height === image.naturalHeight
		) {
			context.clearRect(0, 0, canvas.width, canvas.height);
		} else {
			canvas.width = image.naturalWidth;
			canvas.height = image.naturalHeight;
		}
		context.save();
		context.scale(canvas.width / box.width, canvas.height / box.height);
		context.translate(-box.x, -box.y);
		drawInk(context, document, MASKED_EDGE_WIDTH);
		context.restore();
		context.globalCompositeOperation = "destination-in";
		context.drawImage(image, 0, 0);
		context.globalCompositeOperation = "source-over";

		masked = { ink: document.ink, colors, canvas };
		return canvas;
	};

	const shape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			const document = view.getDocument();
			const teamOutlines = outlinesOf(document.ink);
			if (teamOutlines.every((polygons) => polygons.length === 0)) return;

			if (inkable) {
				const { box } = inkable;
				context.drawImage(
					maskedInk(document, inkable),
					box.x,
					box.y,
					box.width,
					box.height,
				);
				return;
			}

			context.save();
			if (outline) {
				context.beginPath();
				for (const polygon of outline) {
					context.moveTo(polygon[0][0], polygon[0][1]);
					for (const [x, y] of polygon.slice(1)) context.lineTo(x, y);
					context.closePath();
				}
				context.clip("evenodd");
			}
			drawInk(context, document, EDGE_WIDTH / shape.getAbsoluteScale().x);
			context.restore();
		},
	});
	parent.add(shape);

	const brush = new Konva.Circle({
		listening: false,
		visible: false,
		radius: PlanInk.BRUSH_RADIUS,
		stroke: "#ffffff",
		strokeWidth: BRUSH_STROKE_WIDTH,
		strokeScaleEnabled: false,
		shadowColor: "#000000",
		shadowBlur: 2,
		shadowOpacity: 0.9,
		shadowForStrokeEnabled: true,
	});
	overlay.add(brush);

	const unsubscribe = view.subscribe(({ document, previous }) => {
		if (document.ink !== previous.ink || document.teams !== previous.teams) {
			parent.batchDraw();
		}
	});

	return {
		setOutline: (next) => {
			outline = next;
			mask = PlanInk.maskOf(next);
			traced = null;
			masked = null;
			parent.batchDraw();
		},
		setInkable: (next) => {
			inkable = next;
			masked = null;
			parent.batchDraw();
		},
		mask: () => mask,
		showBrush: (center, value = 0) => {
			if (!center) {
				if (brush.visible()) {
					brush.visible(false);
					overlay.batchDraw();
				}
				return;
			}

			const color =
				value === 0 ? null : editor.getDocument().teams[value - 1].color;
			brush.setAttrs({
				x: center[0],
				y: center[1],
				visible: true,
				fill: color ? Color.withAlpha(color, BRUSH_FILL_ALPHA) : undefined,
				dash: color ? undefined : [6, 4],
			});
			overlay.batchDraw();
		},
		destroy: () => {
			unsubscribe();
			shape.destroy();
			brush.destroy();
		},
	};
}

/** A closed curve through the midpoints of the polygon's sides, its corners pulling it. */
function smoothPath(
	context: Konva.Context | CanvasRenderingContext2D,
	polygon: Point[],
) {
	const midpoint = (a: Point, b: Point): Point => [
		(a[0] + b[0]) / 2,
		(a[1] + b[1]) / 2,
	];
	const start = midpoint(polygon[polygon.length - 1], polygon[0]);
	context.moveTo(start[0], start[1]);
	for (let i = 0; i < polygon.length; i++) {
		const corner = polygon[i];
		const end = midpoint(corner, polygon[(i + 1) % polygon.length]);
		context.quadraticCurveTo(corner[0], corner[1], end[0], end[1]);
	}
	context.closePath();
}
