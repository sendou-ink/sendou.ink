/**
 * Handles at the end of the line to where a special used from the player
 * (Trizooka, Reefslider…) is aimed, shown while its player's range is. Dragging
 * one aims the special, kept within its reach, one undo step per drag.
 * Plain Konva, no Solid.
 */

import * as PlanCommands from "../core/PlanCommands";
import { type SlotIndex, teamOfSlot } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import * as PlanReach from "../core/PlanReach";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";

const LEFT_MOUSE_BUTTON = 0;
/** Radius of a handle in map coordinates. */
const HANDLE_RADIUS = 9;
const HANDLE_RING_COLOR = "#ffffff";
const HANDLE_RING_WIDTH = 2.5;

/** See {@link create}. */
export interface AimLayer {
	destroy: () => void;
}

/** Adds the aim handles to `parent`, following the view's board. */
export function create({
	parent,
	editor,
	view,
	canGrab,
}: {
	parent: Konva.Container;
	editor: PlanEditor;
	view: BoardView;
	/** Whether handles can be dragged now, not while panning or drawing over them. */
	canGrab: () => boolean;
}): AimLayer {
	const root = new Konva.Group();
	parent.add(root);
	const handles = new Map<SlotIndex, Konva.Circle>();

	const createHandle = (slot: SlotIndex) => {
		const handle = new Konva.Circle({
			radius: HANDLE_RADIUS,
			stroke: HANDLE_RING_COLOR,
			strokeWidth: HANDLE_RING_WIDTH,
			draggable: true,
		});
		handle.on("dragstart", (event) => {
			const button = (event.evt as MouseEvent | undefined)?.button;
			if (
				!canGrab() ||
				(button !== undefined && button !== LEFT_MOUSE_BUTTON)
			) {
				handle.stopDrag();
				return;
			}
			editor.beginGroup();
		});
		handle.on("dragmove", () => {
			editor.apply(
				PlanCommands.aimSpecial(editor.getDocument(), slot, [
					handle.x(),
					handle.y(),
				]),
			);
			const target = PlanReach.aimTargetOf(editor.getDocument(), slot);
			if (target) handle.position({ x: target[0], y: target[1] });
		});
		handle.on("dragend", () => editor.endGroup());
		handle.on("mouseenter", () => {
			if (canGrab()) parent.getStage()!.container().style.cursor = "grab";
		});
		handle.on("mouseleave", () => {
			if (canGrab()) parent.getStage()!.container().style.cursor = "";
		});

		root.add(handle);
		return handle;
	};

	const render = () => {
		const document = view.getDocument();
		for (const index of document.slots.keys()) {
			const slot = index as SlotIndex;
			const target = document.slots[slot]?.radiusShown
				? PlanReach.aimTargetOf(document, slot)
				: null;
			const existing = handles.get(slot);
			if (!target) {
				existing?.destroy();
				handles.delete(slot);
				continue;
			}

			const handle = existing ?? createHandle(slot);
			handles.set(slot, handle);
			handle.fill(document.teams[teamOfSlot(slot)].color);
			if (!handle.isDragging()) {
				handle.position({ x: target[0], y: target[1] });
			}
		}
	};

	const unsubscribe = view.subscribe(({ document, previous }) => {
		if (
			document.slots !== previous.slots ||
			document.teams !== previous.teams ||
			document.stageId !== previous.stageId ||
			document.objective.mode !== previous.objective.mode
		) {
			render();
		}
	});
	render();

	return {
		destroy: () => {
			unsubscribe();
			root.destroy();
		},
	};
}
