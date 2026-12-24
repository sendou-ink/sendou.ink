/**
 * The Rainmaker over the map, looking like the tower (the game's anchor on a
 * disc), dragged anywhere on the map with the select tool
 * and back onto where it starts, which it snaps to. It shows the count of
 * the team ahead with it there, once the map's floor has loaded (the count
 * layer's to say). A Rainmaker a player carries is not drawn here, their
 * token showing it instead. During a tab switch it glides from its place on
 * the tab left, or fades when only one of the tabs has it on the map. Plain
 * Konva and DOM, no React.
 */

import * as MapProjection from "../core/MapProjection";
import * as PlanCommands from "../core/PlanCommands";
import type { PlanDocument, Point } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import anchorUrl from "../zone-anchor.png";
import type { BoardView } from "./BoardView";
import type * as Konva from "./Konva";
import * as ObjectivePiece from "./ObjectivePiece";

const FULL_COUNT = 100;
/** The height of the anchor on the Rainmaker, in map pixels: the tower's. */
const ICON_HEIGHT = 28;
/** Dragged this near where it starts, in map pixels, the Rainmaker is back on its pedestal. */
const SNAP_DISTANCE = 9;

/** See {@link create}. */
export interface RainmakerLayer {
	/** The world position the Rainmaker starts at on the map shown and the map's projection, `null` for a map without. */
	setStart: (
		start: MapProjection.WorldPoint | null,
		projection: MapProjection.Projection | null,
	) => void;
	/** Shows or hides the Rainmaker, e.g. hidden with the map until the user picked one. */
	setShown: (shown: boolean) => void;
	/** Draws it again when the counts may have changed. */
	refresh: () => void;
	/** Settles once the Rainmaker's picture has loaded, or failed to. */
	ready: Promise<void>;
	destroy: () => void;
}

/** Adds the Rainmaker to `parent`, a layer over the ink that takes presses. */
export function create({
	parent,
	editor,
	view,
	canGrab,
	countsAt,
}: {
	parent: Konva.Layer;
	editor: PlanEditor;
	view: BoardView;
	/** Whether the Rainmaker can be dragged now, not while panning or drawing over it. */
	canGrab: () => boolean;
	/** Each team's count with its carrier at a map point, `null` when that isn't known (yet). */
	countsAt: (point: Point) => [number, number] | null;
}): RainmakerLayer {
	let start: Point | null = null;
	let isShown = true;

	const placeOf = (document: PlanDocument): Point | null => {
		if (document.objective.mode !== "RM" || !start) return null;

		const { rainmaker } = document.objective;
		if (!rainmaker) return start;

		return "position" in rainmaker ? rainmaker.position : null;
	};

	const render = (document: PlanDocument = view.getDocument()) => {
		const leaving = view.leaving();
		const arriving = isShown ? placeOf(document) : null;
		const departing = leaving && isShown ? placeOf(leaving.document) : null;
		const place =
			leaving && arriving && departing
				? between(departing, arriving, leaving.progress)
				: (arriving ?? departing);
		piece.setVisible(place !== null);
		piece.setOpacity(
			!leaving || (arriving && departing)
				? 1
				: arriving
					? leaving.progress
					: 1 - leaving.progress,
		);
		if (place) {
			piece.place(place);

			// the team ahead with the Rainmaker here has the lower count
			const counts = countsAt(place);
			const ahead =
				!counts || counts[0] === counts[1]
					? null
					: counts[0] < counts[1]
						? 0
						: 1;
			piece.setLook(
				counts && ahead !== null && counts[ahead] < FULL_COUNT
					? { color: document.teams[ahead].color, count: counts[ahead] }
					: null,
			);
		}
		parent.batchDraw();
	};

	const piece = ObjectivePiece.create({
		parent,
		editor,
		canGrab,
		iconUrl: anchorUrl,
		iconHeight: ICON_HEIGHT,
		onDrag: (point) => {
			if (!start) return point;

			const isBack =
				Math.hypot(point[0] - start[0], point[1] - start[1]) <= SNAP_DISTANCE;
			editor.apply(
				PlanCommands.moveRainmaker(editor.getDocument(), isBack ? null : point),
			);
			return placeOf(editor.getDocument()) ?? point;
		},
	});

	const unsubscribe = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (
				isTabSwitchFrame ||
				document.objective !== previous.objective ||
				document.teams !== previous.teams ||
				(document.slots !== previous.slots && document.objective.mode === "RM")
			) {
				render(document);
			}
		},
	);

	return {
		setStart: (world, projection) => {
			start =
				world && projection ? MapProjection.toRender(projection, world) : null;
			render();
		},
		setShown: (shown) => {
			isShown = shown;
			render();
		},
		refresh: () => render(),
		ready: piece.ready,
		destroy: () => {
			unsubscribe();
			piece.destroy();
		},
	};
}

function between(from: Point, to: Point, progress: number): Point {
	return [
		from[0] + (to[0] - from[0]) * progress,
		from[1] + (to[1] - from[1]) * progress,
	];
}
