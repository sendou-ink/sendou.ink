/**
 * An objective the user drags over the map with the select tool, the tower
 * or the Rainmaker: its picture on a disc in the colour of the team ahead
 * with it, that team's count written over it. One undo step per drag; where
 * a drag may take it is its layer's to say. Plain Konva and DOM, no React.
 */

import type { Point } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import { TEXT_FONT_FAMILY, TEXT_FONT_WEIGHT } from "./DrawingLook";
import * as Konva from "./Konva";

const LEFT_MOUSE_BUTTON = 0;
/** Sizes in map pixels. */
const PIECE = {
	radius: 19,
	neutralColor: "#9e2190",
	ringWidth: 2.5,
	countFontSize: 17,
	/** The count's outline as a share of the font size. */
	countOutlineWidth: 0.28,
	countOffset: 31,
};

/** See {@link create}. */
export interface ObjectivePiece {
	/** Where its middle is on the map. Left alone while it is being dragged. */
	place: (point: Point) => void;
	/** The colour of its disc and the count over it, `null` for no team's and none. */
	setLook: (look: { color: string; count: number } | null) => void;
	setVisible: (visible: boolean) => void;
	/** 0–1, e.g. fading in or out during a tab switch. */
	setOpacity: (opacity: number) => void;
	/** Settles once its picture has loaded, or failed to. */
	ready: Promise<void>;
	destroy: () => void;
}

/** Adds a piece to `parent`, a layer that takes presses. */
export function create({
	parent,
	editor,
	canGrab,
	iconUrl,
	iconHeight,
	onDrag,
}: {
	parent: Konva.Layer;
	editor: PlanEditor;
	/** Whether it can be dragged now, not while panning or drawing over it. */
	canGrab: () => boolean;
	iconUrl: string;
	/** The picture's height in map pixels. */
	iconHeight: number;
	/** Told the map point it was dragged to, answers where it goes. */
	onDrag: (point: Point) => Point;
}): ObjectivePiece {
	const group = new Konva.Group({ draggable: true, visible: false });
	const disc = new Konva.Circle({
		radius: PIECE.radius,
		fill: PIECE.neutralColor,
		stroke: "#ffffff",
		strokeWidth: PIECE.ringWidth,
		shadowColor: "#000000",
		shadowBlur: 3,
		shadowOpacity: 0.8,
	});
	const icon = new Konva.Image({ image: undefined, listening: false });
	const count = new Konva.Text({
		listening: false,
		visible: false,
		fontFamily: TEXT_FONT_FAMILY,
		fontStyle: TEXT_FONT_WEIGHT,
		fontSize: PIECE.countFontSize,
		fill: "#ffffff",
		stroke: "#000000",
		strokeWidth: PIECE.countFontSize * PIECE.countOutlineWidth,
		fillAfterStrokeEnabled: true,
		align: "center",
		width: 80,
		offsetX: 40,
		y: -PIECE.countOffset - PIECE.countFontSize / 2,
	});
	group.add(disc, icon, count);
	parent.add(group);

	const picture = new window.Image();
	const ready = new Promise<void>((resolve) => {
		picture.onload = () => {
			const width = (picture.naturalWidth / picture.naturalHeight) * iconHeight;
			icon.setAttrs({
				image: picture,
				width,
				height: iconHeight,
				offsetX: width / 2,
				offsetY: iconHeight / 2,
			});
			parent.batchDraw();
			resolve();
		};
		picture.onerror = () => resolve();
	});
	picture.src = iconUrl;

	group.on("dragstart", (event) => {
		const button = (event.evt as MouseEvent | undefined)?.button;
		if (!canGrab() || (button !== undefined && button !== LEFT_MOUSE_BUTTON)) {
			group.stopDrag();
			return;
		}
		editor.beginGroup();
	});
	group.on("dragmove", () => {
		const [x, y] = onDrag([group.x(), group.y()]);
		group.position({ x, y });
	});
	group.on("dragend", () => editor.endGroup());
	group.on("mouseenter", () => {
		if (canGrab()) parent.getStage()!.container().style.cursor = "grab";
	});
	group.on("mouseleave", () => {
		if (canGrab()) parent.getStage()!.container().style.cursor = "";
	});

	return {
		place: ([x, y]) => {
			if (!group.isDragging()) group.position({ x, y });
		},
		setLook: (look) => {
			disc.fill(look?.color ?? PIECE.neutralColor);
			count.setAttrs({
				visible: look !== null,
				text: look ? String(look.count) : "",
			});
		},
		setVisible: (visible) => {
			group.visible(visible);
		},
		setOpacity: (opacity) => {
			group.opacity(opacity);
		},
		ready,
		destroy: () => group.destroy(),
	};
}
