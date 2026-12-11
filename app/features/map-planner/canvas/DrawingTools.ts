/**
 * What a press on the map does with the tool in hand, from pointer down to
 * up: select (click, Shift+click, box) and move drawings, draw with the pen,
 * erase whole drawings, span arrows, lines and shapes, place a text, paint
 * ink. An arrow started or ended on a token or marker is attached to it. New
 * drawings are only previewed until the pointer goes up, then added as one
 * operation. Plain Konva and DOM, no React.
 */
import * as PlanArrows from "../core/PlanArrows";
import * as PlanCommands from "../core/PlanCommands";
import {
	type ArrowDrawing,
	type InkCell,
	type LineStyle,
	newId,
	type Point,
	type SpanDrawing,
	type StrokeDrawing,
	type TeamIndex,
} from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanGeometry from "../core/PlanGeometry";
import * as PlanInk from "../core/PlanInk";
import * as PlanSelection from "../core/PlanSelection";
import type { PlanTools } from "../core/PlanTools";
import type { DrawingLayer } from "./DrawingLayer";
import type { InkLayer } from "./InkLayer";
import type { TextEditor } from "./TextEditor";

/** How far a pointer moves, in screen pixels, before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Pen points closer than this to the last one are skipped, in screen pixels. */
const PEN_POINT_SPACING = 2;
/** Spacing of the points the eraser checks between two pointer positions, in screen pixels. */
const ERASER_STEP = 4;

/** A press being followed, fed the pointer's positions in the stage's container. */
export interface Gesture {
	move: (containerPoint: Point) => void;
	end: (containerPoint: Point) => void;
	/** Stops without finishing, e.g. when a second finger turns it into a pinch. */
	cancel: () => void;
}

/** What the tools need of the canvas. */
export interface ToolContext {
	editor: PlanEditor;
	selection: PlanSelection.PlanSelection;
	tools: PlanTools;
	drawings: DrawingLayer;
	textEditor: TextEditor;
	ink: InkLayer;
	/** The id of the Splat Zone at a map point, `null` for none. */
	zoneAt: (mapPoint: Point) => string | null;
	/** The areas of the Splat Zones shown by id, see `PlanCommands.takeInkedZones`. */
	zoneAreas: () => Point[][];
	/** The id of the Tower Control or Rainmaker checkpoint at a map point, `null` for none. */
	checkpointAt: (mapPoint: Point) => string | null;
	/** The team whose Clam Blitz basket is at a map point, `null` for none. */
	basketAt: (mapPoint: Point) => TeamIndex | null;
	toMap: (containerPoint: Point) => Point;
	/** Where drawings are kept, see `PlanCamera.drawingArea`. */
	drawingArea: () => PlanGeometry.Box;
	/** Screen pixels per map pixel. */
	zoom: () => number;
}

/** Follows a press of the tool in hand at a point of the stage's container. */
export function startGesture(
	context: ToolContext,
	containerPoint: Point,
	{ shiftKey, pointerType }: { shiftKey: boolean; pointerType: string },
): Gesture {
	switch (context.tools.get().tool) {
		case "select":
			return selectGesture(context, containerPoint, shiftKey);
		case "pen":
			return penGesture(context, containerPoint);
		case "eraser":
			return eraserGesture(context, containerPoint);
		case "text":
			return textGesture(context, containerPoint);
		case "arrow":
		case "line":
		case "rectangle":
		case "ellipse":
			return spanGesture(context, containerPoint);
		case "ink":
			return inkGesture(context, containerPoint, pointerType);
	}
}

/**
 * On a drawing (or inside the outline of a selected one) selects it and drags the selection,
 * Shift adding it to or taking it out of the selection. Anywhere else drags a selection box,
 * Shift adding what it touches to the selection; a click there selects nothing, and on a Splat
 * Zone passes its control on to the next team.
 */
function selectGesture(
	context: ToolContext,
	start: Point,
	shiftKey: boolean,
): Gesture {
	const { selection, drawings, editor } = context;
	const selectedIds = PlanSelection.selectedDrawingIds(selection.get());
	const id = drawings.drawingAt(start);

	if (id && shiftKey) {
		selection.set({
			type: "drawings",
			ids: selectedIds.includes(id)
				? selectedIds.filter((selectedId) => selectedId !== id)
				: [...selectedIds, id],
		});
		return { move: () => {}, end: () => {}, cancel: () => {} };
	}

	if (id) {
		const wasSelected = selectedIds.includes(id);
		if (!wasSelected) selection.set({ type: "drawings", ids: [id] });

		const movedIds = PlanSelection.selectedDrawingIds(selection.get());
		const originals = editor
			.getDocument()
			.drawings.filter((drawing) => movedIds.includes(drawing.id));
		const startMap = context.toMap(start);
		const drag = dragTracker(start);

		return {
			move: (point) => {
				if (!drag.moved(point)) return;
				if (drag.justStarted()) editor.beginGroup();

				const [x, y] = context.toMap(point);
				editor.apply(
					PlanCommands.moveDrawings(
						editor.getDocument(),
						originals,
						[x - startMap[0], y - startMap[1]],
						context.drawingArea(),
					),
				);
			},
			end: () => {
				if (drag.started()) {
					editor.endGroup();
				} else if (wasSelected) {
					// a click on one of several selected drawings keeps only it
					selection.set({ type: "drawings", ids: [id] });
				}
			},
			cancel: () => {
				if (drag.started()) editor.endGroup();
			},
		};
	}

	const startMap = context.toMap(start);
	const keptIds = shiftKey ? selectedIds : [];
	const drag = dragTracker(start);

	return {
		move: (point) => {
			if (!drag.moved(point)) return;

			const box = PlanGeometry.boxFromCorners(startMap, context.toMap(point));
			drawings.showSelectionBox(box);
			const boxedIds = drawings.drawingsInBox(box);
			selection.set({
				type: "drawings",
				ids: [
					...keptIds,
					...boxedIds.filter((boxedId) => !keptIds.includes(boxedId)),
				],
			});
		},
		end: () => {
			drawings.showSelectionBox(null);
			if (drag.started() || shiftKey) return;

			selection.set(null);
			const zoneId = context.zoneAt(startMap);
			if (zoneId) {
				editor.apply(PlanCommands.cycleZone(editor.getDocument(), zoneId));
				return;
			}

			const checkpointId = context.checkpointAt(startMap);
			if (checkpointId) {
				editor.apply(
					PlanCommands.toggleCheckpoint(editor.getDocument(), checkpointId),
				);
				return;
			}

			const basketTeam = context.basketAt(startMap);
			if (basketTeam !== null) {
				editor.apply(
					PlanCommands.toggleBasket(editor.getDocument(), basketTeam),
				);
			}
		},
		cancel: () => drawings.showSelectionBox(null),
	};
}

function penGesture(context: ToolContext, start: Point): Gesture {
	const { color, size, lineStyle } = context.tools.get();
	const points: Point[] = [withinArea(context, context.toMap(start))];
	const stroke = (): StrokeDrawing => ({
		id: "preview",
		type: "stroke",
		color,
		size,
		...lineStyleOf(lineStyle),
		points,
	});
	context.drawings.showPreview(stroke());

	return {
		move: (point) => {
			const mapPoint = withinArea(context, context.toMap(point));
			const last = points[points.length - 1];
			if (
				Math.hypot(mapPoint[0] - last[0], mapPoint[1] - last[1]) *
					context.zoom() <
				PEN_POINT_SPACING
			) {
				return;
			}

			points.push(mapPoint);
			context.drawings.showPreview(stroke());
		},
		end: () => {
			context.drawings.showPreview(null);
			context.editor.apply({
				type: "addDrawing",
				drawing: { ...stroke(), id: newId(), points: points.map(rounded) },
			});
		},
		cancel: () => context.drawings.showPreview(null),
	};
}

/** Removes every drawing the pointer passes over, the whole drag one undo step. */
function eraserGesture(context: ToolContext, start: Point): Gesture {
	const { editor, drawings } = context;
	let last = start;

	const eraseAt = (point: Point) => {
		const id = drawings.drawingAt(point);
		if (id) {
			editor.apply(PlanCommands.removeDrawings(editor.getDocument(), [id]));
		}
	};

	editor.beginGroup();
	eraseAt(start);

	return {
		move: (point) => {
			const steps = Math.max(
				1,
				Math.ceil(
					Math.hypot(point[0] - last[0], point[1] - last[1]) / ERASER_STEP,
				),
			);
			for (let step = 1; step <= steps; step++) {
				eraseAt([
					last[0] + ((point[0] - last[0]) * step) / steps,
					last[1] + ((point[1] - last[1]) * step) / steps,
				]);
			}
			last = point;
		},
		end: editor.endGroup,
		cancel: editor.endGroup,
	};
}

/**
 * Paints the ink in hand along the drag, the whole stroke one undo step, a Splat Zone painted
 * over going to the ink's team with it. A stroke cancelled (Escape, a second finger starting a
 * pinch) is taken back.
 */
function inkGesture(
	context: ToolContext,
	start: Point,
	pointerType: string,
): Gesture {
	const { editor, ink } = context;
	const value = context.tools.get().ink;
	const { ink: inkBefore, objective: objectiveBefore } = editor.getDocument();
	let last = context.toMap(start);

	const paintTo = (point: Point) => {
		ink.showBrush(point, value);
		const mask = ink.mask();
		if (mask) {
			editor.apply(
				PlanInk.paint(editor.getDocument(), {
					from: last,
					to: point,
					value,
					mask,
				}),
			);
			if (value !== 0) {
				editor.apply(
					PlanCommands.takeInkedZones(editor.getDocument(), {
						areas: context.zoneAreas(),
						team: value === 1 ? 0 : 1,
						inkBefore,
					}),
				);
			}
		}
		last = point;
	};
	const finish = () => {
		if (pointerType === "touch") ink.showBrush(null);
		editor.endGroup();
	};

	editor.beginGroup();
	paintTo(last);

	return {
		move: (point) => paintTo(context.toMap(point)),
		end: finish,
		cancel: () => {
			const inkNow = editor.getDocument().ink;
			const cells = inkBefore.flatMap(
				(cell, index): Array<[number, InkCell]> =>
					inkNow[index] === cell ? [] : [[index, cell]],
			);
			if (cells.length > 0) editor.apply({ type: "setInk", cells });
			if (objectiveBefore.mode === "SZ") {
				editor.apply({
					type: "updateObjective",
					patch: { mode: "SZ", zones: objectiveBefore.zones },
				});
			}
			ink.showBrush(null);
			editor.endGroup();
		},
	};
}

/** A label is placed where the press ends; on an existing one it is edited instead. A press while a label is being typed only saves it. */
function textGesture(context: ToolContext, start: Point): Gesture {
	const wasEditing = context.textEditor.isOpen();

	return {
		move: () => {},
		end: (point) => {
			if (wasEditing) return;

			const id = context.drawings.drawingAt(point);
			const existing = context.editor
				.getDocument()
				.drawings.find((drawing) => drawing.id === id);
			if (existing?.type === "text") {
				context.textEditor.openExisting(existing.id);
				return;
			}
			context.textEditor.openNew(
				rounded(withinArea(context, context.toMap(start))),
			);
		},
		cancel: () => {},
	};
}

/**
 * Arrows, lines, rectangles and ellipses span from where the press starts to where it ends. An
 * arrow starting or ending on a token or marker is attached to it, from its middle.
 */
function spanGesture(context: ToolContext, start: Point): Gesture {
	const { tool, color, size, lineStyle } = context.tools.get();
	const document = () => context.editor.getDocument();
	const startPoint = withinArea(context, context.toMap(start));
	const fromPiece =
		tool === "arrow" ? PlanArrows.pieceAt(document(), startPoint) : null;
	const from =
		(fromPiece && PlanArrows.pieceOnMap(document(), fromPiece)) ?? startPoint;
	const drag = dragTracker(start);
	let to = from;
	let toPiece: ArrowDrawing["toPiece"];
	const span = (): SpanDrawing | ArrowDrawing => {
		const common = {
			id: "preview",
			color,
			size,
			...lineStyleOf(lineStyle),
			from,
			to,
		};
		if (tool !== "arrow") {
			return { ...common, type: tool as SpanDrawing["type"] };
		}

		return {
			...common,
			type: "arrow",
			...(fromPiece ? { fromPiece } : {}),
			...(toPiece ? { toPiece } : {}),
		};
	};

	return {
		move: (point) => {
			if (!drag.moved(point)) return;

			to = withinArea(context, context.toMap(point));
			if (tool === "arrow") {
				const piece = PlanArrows.pieceAt(document(), to);
				const isOtherPiece =
					piece && !PlanArrows.isSamePiece(piece, fromPiece ?? undefined);
				toPiece = isOtherPiece ? piece : undefined;
				to = (isOtherPiece && PlanArrows.pieceOnMap(document(), piece)) || to;
			}
			context.drawings.showPreview(span());
		},
		end: () => {
			context.drawings.showPreview(null);
			if (!drag.started()) return;

			context.editor.apply({
				type: "addDrawing",
				drawing: {
					...span(),
					id: newId(),
					from: rounded(from),
					to: rounded(to),
				},
			});
		},
		cancel: () => context.drawings.showPreview(null),
	};
}

/** Tells a click from a drag: a press becomes a drag once it moved {@link DRAG_THRESHOLD}. */
function dragTracker(start: Point) {
	let started = false;
	let isFirstMove = false;

	return {
		/** Whether the press is a drag by now, given its latest point. */
		moved: (point: Point) => {
			isFirstMove = false;
			if (started) return true;
			if (
				Math.hypot(point[0] - start[0], point[1] - start[1]) < DRAG_THRESHOLD
			) {
				return false;
			}

			started = true;
			isFirstMove = true;
			return true;
		},
		/** Whether the last {@link moved} turned the press into a drag. */
		justStarted: () => isFirstMove,
		started: () => started,
	};
}

function lineStyleOf(lineStyle: LineStyle) {
	return lineStyle === "solid" ? {} : { lineStyle };
}

function withinArea(context: ToolContext, [x, y]: Point): Point {
	const box = context.drawingArea();

	return [
		Math.min(Math.max(x, box.x), box.x + box.width),
		Math.min(Math.max(y, box.y), box.y + box.height),
	];
}

function rounded([x, y]: Point): Point {
	return [Math.round(x), Math.round(y)];
}
