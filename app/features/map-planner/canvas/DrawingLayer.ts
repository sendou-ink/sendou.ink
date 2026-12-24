/**
 * The plan's drawings as `DrawingLook` draws them, in the plan's order, plus
 * what the drawing tools show while they work: the drawing being drawn, the
 * selection box, outlines of the selected drawings, handles resizing a single
 * selected rectangle, ellipse or text and handles moving the ends of a single
 * selected arrow or line and bending an arrow. Arrows attached to pieces are
 * redrawn as the pieces move. Answers what is under a point or inside a box
 * for the tools. Plain Konva, no React.
 */

import * as R from "remeda";
import * as PlanArrows from "../core/PlanArrows";
import * as PlanCommands from "../core/PlanCommands";
import type {
	ArrowDrawing,
	PlanDocument,
	PlanDrawing,
	Point,
	SpanDrawing,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanGeometry from "../core/PlanGeometry";
import * as PlanSelection from "../core/PlanSelection";
import * as DrawingLook from "./DrawingLook";
import * as Konva from "./Konva";

/** How far from a drawing's line a pointer still hits it, in screen pixels. */
const HIT_SLOP = 6;
const SELECTION_COLOR = "#38bdf8";
/** Outline of a selected drawing: gap to the drawing and line width, in screen pixels. */
const SELECTION_OUTLINE = { padding: 6, width: 1.5 };
const HANDLE_SIZE = 10;
/** Radius of the handles at an arrow's or line's ends and an arrow's middle, in screen pixels. */
const LINE_HANDLE_RADIUS = { end: 6, bend: 5 };
/** Smallest a rectangle, ellipse or text can be resized to, in screen pixels. */
const MIN_RESIZE = 8;
const SELECTION_BOX_FILL = "rgba(56, 189, 248, 0.12)";
/** Texts only grow and shrink as a whole, so only from their corners. */
const CORNER_ANCHORS = ["top-left", "top-right", "bottom-left", "bottom-right"];
const ALL_ANCHORS = [
	...CORNER_ANCHORS,
	"top-center",
	"middle-right",
	"middle-left",
	"bottom-center",
];

/** See {@link create}. */
export interface DrawingLayer {
	/** The id of the topmost drawing under a point of the stage's container, `null` for none. */
	drawingAt: (containerPoint: Point) => string | null;
	/** Ids of the drawings whose line (or, for a text, its box) touches the box, in map coordinates. */
	drawingsInBox: (box: PlanGeometry.Box) => string[];
	/** The box around everything drawn, in map coordinates, `null` while there are no drawings. */
	extent: () => PlanGeometry.Box | null;
	/** Whether a point of the stage's container is on a resize handle. */
	isOnHandle: (containerPoint: Point) => boolean;
	/** Draws a drawing that isn't part of the plan yet on top of the others, `null` to stop. */
	showPreview: (drawing: PlanDrawing | null) => void;
	/** Draws the selection box being dragged, in map coordinates, `null` to stop. */
	showSelectionBox: (box: PlanGeometry.Box | null) => void;
	/** Leaves a drawing out while it is edited elsewhere, e.g. a text in its text field. */
	setHidden: (id: string | null) => void;
	/** Keeps what is sized in screen pixels the same size after a zoom. */
	onZoom: () => void;
	destroy: () => void;
}

/**
 * Adds the drawings to `parent` and what shows and edits the selection to `overlay`, on a layer
 * above every other so its handles can always be grabbed.
 */
export function create({
	parent,
	overlay,
	editor,
	selection,
	drawingArea,
}: {
	parent: Konva.Layer;
	overlay: Konva.Container;
	editor: PlanEditor;
	selection: PlanSelection.PlanSelection;
	/** Where drawings are kept, see `PlanCamera.drawingArea`. */
	drawingArea: () => PlanGeometry.Box;
}): DrawingLayer {
	const root = new Konva.Group();
	const nodes = new Map<string, Konva.Shape>();
	/** The drawing each node was last updated to, unchanged drawings keeping their object in the plan. */
	const drawnAs = new Map<Konva.Shape, PlanDrawing>();
	const idsOfNodes = new Map<Konva.Shape, string>();
	let preview: { node: Konva.Shape; type: PlanDrawing["type"] } | null = null;
	let hiddenId: string | null = null;
	parent.add(root);

	const outlines = new Konva.Group({ listening: false });
	const selectionBox = new Konva.Rect({
		visible: false,
		listening: false,
		fill: SELECTION_BOX_FILL,
		stroke: SELECTION_COLOR,
		strokeScaleEnabled: false,
		strokeWidth: 1,
	});
	const transformer = new Konva.Transformer({
		rotateEnabled: false,
		flipEnabled: false,
		ignoreStroke: true,
		anchorSize: HANDLE_SIZE,
		anchorStroke: SELECTION_COLOR,
		anchorFill: "#ffffff",
		anchorCornerRadius: 2,
		borderStroke: SELECTION_COLOR,
		borderStrokeWidth: SELECTION_OUTLINE.width,
		padding: SELECTION_OUTLINE.padding,
		boundBoxFunc: (oldBox, newBox) =>
			Math.abs(newBox.width) < MIN_RESIZE ||
			Math.abs(newBox.height) < MIN_RESIZE
				? oldBox
				: newBox,
	});
	const lineHandles = new Konva.Group();
	overlay.add(outlines, selectionBox, transformer, lineHandles);
	/** The arrow or line the line handles are on. */
	let lineHandleTarget: string | null = null;
	let draggedLineHandle: LineHandle | null = null;
	const lineHandleNodes = {
		from: lineHandleNode("end"),
		to: lineHandleNode("end"),
		bend: lineHandleNode("bend"),
	} satisfies Record<LineHandle, Konva.Circle>;
	for (const [handle, node] of R.entries(lineHandleNodes)) {
		lineHandles.add(node);
		node.on("dragstart", () => {
			draggedLineHandle = handle;
			editor.beginGroup();
		});
		node.on("dragmove", () => {
			if (!lineHandleTarget) return;

			const document = editor.getDocument();
			const area = drawingArea();
			const point: Point = [
				R.clamp(node.x(), { min: area.x, max: area.x + area.width }),
				R.clamp(node.y(), { min: area.y, max: area.y + area.height }),
			];
			node.position({ x: point[0], y: point[1] });
			editor.apply(
				handle === "bend"
					? PlanCommands.bendArrow(document, lineHandleTarget, point)
					: PlanCommands.moveDrawingEnd(
							document,
							lineHandleTarget,
							handle,
							point,
							drawingArea(),
						),
			);
		});
		node.on("dragend", () => {
			draggedLineHandle = null;
			editor.endGroup();
			renderSelection();
		});
		node.on("mouseenter", () => {
			parent.getStage()!.container().style.cursor = "move";
		});
		node.on("mouseleave", () => {
			parent.getStage()!.container().style.cursor = "";
		});
	}

	const zoom = () => parent.getStage()?.scaleX() ?? 1;

	const hitStrokeWidthOf = (drawing: PlanDrawing) =>
		DrawingLook.strokeWidthOf(drawing.size) + (HIT_SLOP * 2) / zoom();

	const drawingById = (id: string) =>
		editor.getDocument().drawings.find((drawing) => drawing.id === id);

	transformer.on("transformstart", editor.beginGroup);
	transformer.on("transformend", editor.endGroup);
	transformer.on("transform", () => {
		const node = transformer.nodes()[0] as Konva.Shape | undefined;
		const id = node ? idsOfNodes.get(node) : undefined;
		const drawing = id ? drawingById(id) : undefined;
		if (!node || !id || !drawing) return;

		if (drawing.type === "text") {
			editor.apply(
				PlanCommands.scaleText(
					editor.getDocument(),
					id,
					{ position: [node.x(), node.y()], scale: node.scaleX() },
					drawingArea(),
				),
			);
		} else if (drawing.type === "rectangle") {
			editor.apply(
				PlanCommands.resizeShape(
					editor.getDocument(),
					id,
					{
						x: node.x(),
						y: node.y(),
						width: node.width() * node.scaleX(),
						height: node.height() * node.scaleY(),
					},
					drawingArea(),
				),
			);
		} else if (node instanceof Konva.Ellipse) {
			const radiusX = node.radiusX() * node.scaleX();
			const radiusY = node.radiusY() * node.scaleY();
			editor.apply(
				PlanCommands.resizeShape(
					editor.getDocument(),
					id,
					{
						x: node.x() - radiusX,
						y: node.y() - radiusY,
						width: radiusX * 2,
						height: radiusY * 2,
					},
					drawingArea(),
				),
			);
		}
	});

	const boundsOfNode = (node: Konva.Shape): PlanGeometry.Box =>
		node.getClientRect({ relativeTo: parent });

	const renderLineHandles = (drawing: ArrowDrawing | SpanDrawing | null) => {
		lineHandleTarget = drawing?.id ?? null;
		lineHandles.visible(Boolean(drawing));
		if (!drawing) return;

		const document = editor.getDocument();
		const places = lineHandlePlaces(document, drawing);
		for (const [handle, node] of R.entries(lineHandleNodes)) {
			const place = places[handle];
			node.visible(Boolean(place));
			if (!place) continue;

			node.radius(
				LINE_HANDLE_RADIUS[handle === "bend" ? "bend" : "end"] / zoom(),
			);
			node.fill(place.isAttached ? SELECTION_COLOR : "#ffffff");
			if (handle !== draggedLineHandle) {
				node.position({ x: place.point[0], y: place.point[1] });
			}
		}
	};

	const renderSelection = () => {
		const ids = PlanSelection.selectedDrawingIds(selection.get()).filter(
			(id) => id !== hiddenId,
		);
		const selectedNodes = ids.flatMap((id) => nodes.get(id) ?? []);
		const single = selectedNodes.length === 1 ? drawingById(ids[0]) : null;
		const resizable =
			single && ["rectangle", "ellipse", "text"].includes(single.type)
				? selectedNodes[0]
				: null;
		const withLineHandles =
			single?.type === "arrow" || single?.type === "line" ? single : null;
		renderLineHandles(withLineHandles);

		if (resizable) {
			const isText = drawingById(ids[0])?.type === "text";
			transformer.keepRatio(isText);
			transformer.enabledAnchors(isText ? CORNER_ANCHORS : ALL_ANCHORS);
			if (transformer.nodes()[0] !== resizable) transformer.nodes([resizable]);
		} else if (transformer.nodes().length > 0) {
			transformer.nodes([]);
		}

		// destroying none would still redraw the layer, on every move of a dragged token
		if (outlines.hasChildren()) outlines.destroyChildren();
		if (resizable || withLineHandles) return;

		const padding = SELECTION_OUTLINE.padding / zoom();
		for (const node of selectedNodes) {
			const box = boundsOfNode(node);
			outlines.add(
				new Konva.Rect({
					x: box.x - padding,
					y: box.y - padding,
					width: box.width + padding * 2,
					height: box.height + padding * 2,
					stroke: SELECTION_COLOR,
					strokeWidth: SELECTION_OUTLINE.width,
					strokeScaleEnabled: false,
				}),
			);
		}
	};

	/**
	 * What was drawn last, so a change of anything else (ink painted, a token dragged while no
	 * arrow is attached to a piece) leaves the drawings be.
	 */
	let rendered: {
		drawings: PlanDrawing[];
		hiddenId: string | null;
		pieces: Pick<PlanDocument, "slots" | "markers"> | null;
	} | null = null;
	const render = () => {
		const document = editor.getDocument();
		const pieces = PlanArrows.hasAttachedEnds(document)
			? { slots: document.slots, markers: document.markers }
			: null;
		const havePiecesMoved =
			rendered?.pieces?.slots !== pieces?.slots ||
			rendered?.pieces?.markers !== pieces?.markers;
		if (
			rendered?.drawings === document.drawings &&
			rendered.hiddenId === hiddenId &&
			!havePiecesMoved
		) {
			return;
		}
		rendered = { drawings: document.drawings, hiddenId, pieces };

		const existingIds = new Set(document.drawings.map((drawing) => drawing.id));

		for (const [id, node] of nodes) {
			if (existingIds.has(id)) continue;
			node.destroy();
			nodes.delete(id);
			idsOfNodes.delete(node);
			drawnAs.delete(node);
		}

		for (const [index, drawing] of document.drawings.entries()) {
			let node = nodes.get(drawing.id);
			if (!node) {
				node = DrawingLook.createNode(drawing);
				nodes.set(drawing.id, node);
				idsOfNodes.set(node, drawing.id);
				root.add(node);
			}
			const isAttached =
				drawing.type === "arrow" && (drawing.fromPiece || drawing.toPiece);
			if (drawnAs.get(node) !== drawing || (isAttached && havePiecesMoved)) {
				DrawingLook.update(node, drawing, document);
				node.hitStrokeWidth(hitStrokeWidthOf(drawing));
				drawnAs.set(node, drawing);
			}
			node.visible(drawing.id !== hiddenId);
			if (node.zIndex() !== index) node.zIndex(index);
		}

		const selectedIds = PlanSelection.selectedDrawingIds(selection.get());
		const remainingIds = selectedIds.filter((id) => existingIds.has(id));
		if (remainingIds.length !== selectedIds.length) {
			// renders the selection through the selection's listener
			selection.set({ type: "drawings", ids: remainingIds });
			return;
		}
		renderSelection();
	};

	const unsubscribeEditor = editor.subscribe(render);
	const unsubscribeSelection = selection.subscribe(renderSelection);
	render();

	return {
		drawingAt: ([x, y]) => {
			const shape = parent.getIntersection({ x, y });
			return shape ? (idsOfNodes.get(shape) ?? null) : null;
		},
		drawingsInBox: (box) => {
			const document = editor.getDocument();

			return document.drawings
				.filter((drawing) => {
					const outline =
						PlanGeometry.outlineOf(document, drawing) ??
						PlanGeometry.boxOutline(boundsOfNode(nodes.get(drawing.id)!));
					return PlanGeometry.polylineTouchesBox(outline, box);
				})
				.map((drawing) => drawing.id);
		},
		extent: () =>
			editor.getDocument().drawings.length > 0
				? root.getClientRect({ relativeTo: parent })
				: null,
		isOnHandle: ([x, y]) => {
			const shape = overlay.getLayer()?.getIntersection({ x, y });
			const handleParent = shape?.getParent();
			return handleParent === transformer || handleParent === lineHandles;
		},
		showPreview: (drawing) => {
			if (!drawing) {
				preview?.node.destroy();
				preview = null;
				return;
			}

			if (preview?.type !== drawing.type) {
				preview?.node.destroy();
				preview = {
					node: DrawingLook.createNode(drawing),
					type: drawing.type,
				};
				preview.node.listening(false);
				parent.add(preview.node);
			}
			DrawingLook.update(preview.node, drawing, editor.getDocument());
		},
		showSelectionBox: (box) => {
			selectionBox.visible(Boolean(box));
			if (box) selectionBox.setAttrs(box);
		},
		setHidden: (id) => {
			hiddenId = id;
			render();
		},
		onZoom: () => {
			for (const drawing of editor.getDocument().drawings) {
				nodes.get(drawing.id)?.hitStrokeWidth(hitStrokeWidthOf(drawing));
			}
			renderSelection();
		},
		destroy: () => {
			unsubscribeEditor();
			unsubscribeSelection();
			root.destroy();
			preview?.node.destroy();
			outlines.destroy();
			selectionBox.destroy();
			transformer.destroy();
			lineHandles.destroy();
		},
	};
}

type LineHandle = PlanArrows.ArrowEnd | "bend";

function lineHandleNode(kind: "end" | "bend") {
	return new Konva.Circle({
		draggable: true,
		stroke: SELECTION_COLOR,
		strokeWidth: kind === "end" ? 2 : 1.5,
		strokeScaleEnabled: false,
	});
}

/** Where the handles of an arrow or a line are: at its drawn ends and, for an arrow, the middle of its curve. */
function lineHandlePlaces(
	document: PlanDocument,
	drawing: ArrowDrawing | SpanDrawing,
): Record<LineHandle, { point: Point; isAttached: boolean } | null> {
	if (drawing.type !== "arrow") {
		return {
			from: { point: drawing.from, isAttached: false },
			to: { point: drawing.to, isAttached: false },
			bend: null,
		};
	}

	const path = PlanArrows.pathOf(document, drawing);
	const isAttached = (piece: ArrowDrawing["fromPiece"]) =>
		Boolean(piece && PlanArrows.pieceOnMap(document, piece));

	return {
		from: { point: path[0], isAttached: isAttached(drawing.fromPiece) },
		to: {
			point: path[path.length - 1],
			isAttached: isAttached(drawing.toPiece),
		},
		bend: { point: PlanArrows.middleOf(document, drawing), isAttached: false },
	};
}
