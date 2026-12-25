/**
 * Tower Control's objective over the map: the tower's track, each team's
 * checkpoints with the counts the game shows at them (on arrival and once
 * cleared, `79-67`), and the tower itself, dragged along the track with the
 * select tool, snapping to the checkpoints and to where it starts, clearing
 * the checkpoints it is pushed past and taking the players on it along. During a tab switch the tower
 * glides along the track and a checkpoint cleared on one tab only fades. What
 * the counts are is `MapTower`'s to say. Plain Konva and DOM, no Solid.
 */

import * as R from "remeda";
import * as MapProjection from "../core/MapProjection";
import * as MapTower from "../core/MapTower";
import * as PlanCommands from "../core/PlanCommands";
import type { PlanDocument, Point } from "../core/PlanDocument";
import type { PlanEditor } from "../core/PlanEditor";
import anchorUrl from "../zone-anchor.png";
import type { BoardView } from "./BoardView";
import { TEXT_FONT_FAMILY, TEXT_FONT_WEIGHT } from "./DrawingLook";
import * as Konva from "./Konva";
import * as ObjectivePiece from "./ObjectivePiece";

/** The track: a light line on a dark one, widths in map pixels. */
const TRACK = {
	color: "rgba(255, 255, 255, 0.9)",
	width: 2.5,
	edgeColor: "rgba(16, 16, 24, 0.7)",
	edgeWidth: 6,
};
/** A checkpoint's disc on the track and the count over it, sizes in map pixels. */
const CHECKPOINT = {
	radius: 9,
	ringWidth: 2.5,
	clearedColor: "#5c5c66",
	fontSize: 15,
	/** The outline's width as a share of the font size. */
	outlineWidth: 0.28,
	labelOffset: 15,
	/** A click this near its middle is on it. */
	hitRadius: 14,
};
/** The height of the anchor on the tower, in map pixels. */
const TOWER_ICON_HEIGHT = 28;
/** Dragged this near a checkpoint or its start, in map pixels, the tower stops right at it. */
const SNAP_DISTANCE = 9;
/** A token dropped this near the tower's middle, in map pixels, gets on it. */
const BOARD_DISTANCE = 30;

type TrackCheckpoint = MapTower.Track["checkpoints"][number];

/** See {@link create}. */
export interface TowerLayer {
	/** The tower's ways on the map shown and the map's projection, `null` for a map without. */
	setTrack: (
		data: MapTower.MapTowerData | null,
		projection: MapProjection.Projection | null,
	) => void;
	/** Shows or hides the objective, e.g. hidden with the map until the user picked one. */
	setShown: (shown: boolean) => void;
	/** The id of the checkpoint at a map point, `null` when there is none, it is hidden or the mode isn't Tower Control. */
	checkpointAt: (point: Point) => string | null;
	/** Where the tower stands on the map, `null` when it is hidden, the map has no track or the mode isn't Tower Control. */
	towerPoint: () => Point | null;
	/** Whether a token dropped at a map point is dropped on the tower. */
	isOnTower: (point: Point) => boolean;
	/** Settles once the tower's icon has loaded, or failed to. */
	ready: Promise<void>;
	destroy: () => void;
}

/** Adds the track and the tower to `parent`, a layer over the ink that takes presses. */
export function create({
	parent,
	editor,
	view,
	canGrab,
}: {
	parent: Konva.Layer;
	editor: PlanEditor;
	view: BoardView;
	/** Whether the tower can be dragged now, not while panning or drawing over it. */
	canGrab: () => boolean;
}): TowerLayer {
	let map: {
		track: MapTower.Track;
		projection: MapProjection.Projection;
		/** The track as the map shows it. */
		line: Point[];
	} | null = null;
	let isShown = true;

	const shownMap = () =>
		isShown && view.getDocument().objective.mode === "TC" ? map : null;
	const pointAt = (fraction: number) =>
		MapProjection.toRender(
			map!.projection,
			MapTower.positionAt(map!.track, fraction),
		);
	/** Where the tower of the document stands on the map, the editor's when left out. */
	const towerPoint = (document = editor.getDocument()) =>
		pointAt(
			(document.objective.mode === "TC" ? document.objective.tower : null) ??
				map!.track.startFraction,
		);

	const trackShape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			const shown = shownMap();
			const { objective, teams } = view.getDocument();
			if (!shown || objective.mode !== "TC") return;

			context.lineJoin = "round";
			context.lineCap = "round";
			for (const [color, width] of [
				[TRACK.edgeColor, TRACK.edgeWidth],
				[TRACK.color, TRACK.width],
			] as const) {
				context.beginPath();
				for (const [index, [x, y]] of shown.line.entries()) {
					if (index === 0) {
						context.moveTo(x, y);
					} else {
						context.lineTo(x, y);
					}
				}
				context.strokeStyle = color;
				context.lineWidth = width;
				context.stroke();
			}

			context.font = `${TEXT_FONT_WEIGHT} ${CHECKPOINT.fontSize}px ${TEXT_FONT_FAMILY}`;
			context.textAlign = "center";
			context.textBaseline = "middle";
			const leaving = view.leaving();
			for (const checkpoint of shown.track.checkpoints) {
				const look = checkpointLook(objective, teams, checkpoint);
				const leftLook = leaving
					? checkpointLook(
							leaving.document.objective,
							leaving.document.teams,
							checkpoint,
						)
					: look;
				const at = pointAt(checkpoint.fraction);
				if (!leaving || R.isDeepEqual(leftLook, look)) {
					drawCheckpoint(context, checkpoint, at, look, 1);
					continue;
				}

				// the look left stays whole under the new one coming in, like a zone changing hands
				drawCheckpoint(context, checkpoint, at, leftLook, 1);
				drawCheckpoint(context, checkpoint, at, look, leaving.progress);
			}
		},
	});

	parent.add(trackShape);

	const render = (document: PlanDocument = view.getDocument()) => {
		const shown = shownMap();
		tower.setVisible(shown !== null);
		if (shown && document.objective.mode === "TC") {
			const fractionOf = ({ objective }: PlanDocument) =>
				objective.mode === "TC"
					? (objective.tower ?? shown.track.startFraction)
					: shown.track.startFraction;
			const leaving = view.leaving();
			const end = fractionOf(document);
			const fraction = leaving
				? fractionOf(leaving.document) +
					(end - fractionOf(leaving.document)) * leaving.progress
				: end;
			tower.place(pointAt(fraction));

			// the team pushing the tower has the lower count, the tab left's checkpoints counting until it is in place
			const counted = leaving?.document ?? document;
			const counts = MapTower.countsAt(
				shown.track,
				fraction,
				counted.objective.mode === "TC"
					? counted.objective.clearedCheckpoints
					: [],
			);
			const pusher =
				counts[0] < counts[1] ? 0 : counts[1] < counts[0] ? 1 : null;
			tower.setLook(
				pusher === null
					? null
					: { color: counted.teams[pusher].color, count: counts[pusher] },
			);
		}
		parent.batchDraw();
	};

	/** The place on the track for the tower dragged to a map point, `null` for where it starts. */
	const placeAt = (point: Point) => {
		const { track, projection } = map!;
		const fraction = MapTower.fractionNear(track, projection, point);
		const [x, y] = pointAt(fraction);
		const stops = [
			{ fraction: track.startFraction, place: null },
			...track.checkpoints.map((checkpoint) => ({
				fraction: checkpoint.fraction,
				place: checkpoint.fraction as number | null,
			})),
		];
		for (const stop of stops) {
			const [stopX, stopY] = pointAt(stop.fraction);
			if (Math.hypot(stopX - x, stopY - y) <= SNAP_DISTANCE) return stop.place;
		}
		return fraction;
	};

	const tower = ObjectivePiece.create({
		parent,
		editor,
		canGrab,
		iconUrl: anchorUrl,
		iconHeight: TOWER_ICON_HEIGHT,
		onDrag: (point) => {
			if (!map) return point;

			const place = placeAt(point);
			const document = editor.getDocument();
			const from =
				document.objective.mode === "TC" ? document.objective.tower : null;
			const [fromX, fromY] = towerPoint(document);
			const to = pointAt(place ?? map.track.startFraction);
			editor.apply(
				PlanCommands.moveTower(document, place, {
					passedCheckpoints: MapTower.checkpointsPassed(map.track, from, place),
					shift: [to[0] - fromX, to[1] - fromY],
				}),
			);
			return to;
		},
	});

	const unsubscribe = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (
				isTabSwitchFrame ||
				document.objective !== previous.objective ||
				document.teams !== previous.teams
			) {
				render(document);
			}
		},
	);

	return {
		setTrack: (data, projection) => {
			if (data && projection) {
				const track = MapTower.trackOf(data);
				map = {
					track,
					projection,
					line: track.points.map((point) =>
						MapProjection.toRender(projection, point),
					),
				};
			} else {
				map = null;
			}
			render();
		},
		setShown: (shown) => {
			isShown = shown;
			render();
		},
		checkpointAt: ([x, y]) => {
			const shown = shownMap();
			if (!shown) return null;

			return (
				shown.track.checkpoints.find((checkpoint) => {
					const [atX, atY] = pointAt(checkpoint.fraction);
					return Math.hypot(atX - x, atY - y) <= CHECKPOINT.hitRadius;
				})?.id ?? null
			);
		},
		towerPoint: () => (shownMap() ? towerPoint() : null),
		isOnTower: ([x, y]) => {
			if (!shownMap()) return false;

			const [towerX, towerY] = towerPoint();
			return Math.hypot(x - towerX, y - towerY) <= BOARD_DISTANCE;
		},
		ready: tower.ready,
		destroy: () => {
			unsubscribe();
			trackShape.destroy();
			tower.destroy();
		},
	};
}

/** What a checkpoint looks like on a board: its disc's colour and whether it is cleared. */
function checkpointLook(
	objective: PlanDocument["objective"],
	teams: PlanDocument["teams"],
	checkpoint: TrackCheckpoint,
) {
	const isCleared =
		objective.mode === "TC" &&
		objective.clearedCheckpoints.includes(checkpoint.id);

	return {
		isCleared,
		color: isCleared ? CHECKPOINT.clearedColor : teams[checkpoint.team].color,
	};
}

function drawCheckpoint(
	context: Konva.Context,
	checkpoint: TrackCheckpoint,
	[x, y]: Point,
	look: ReturnType<typeof checkpointLook>,
	alpha: number,
) {
	context.save();
	context.globalAlpha = alpha;
	context.beginPath();
	context.arc(x, y, CHECKPOINT.radius, 0, Math.PI * 2, false);
	context.fillStyle = look.color;
	context.fill();
	context.strokeStyle = "#ffffff";
	context.lineWidth = CHECKPOINT.ringWidth;
	context.stroke();

	const count = `${checkpoint.countOnArrival}-${checkpoint.countOnceCleared}`;
	context.lineWidth = CHECKPOINT.fontSize * CHECKPOINT.outlineWidth;
	context.strokeStyle = "#000000";
	context.strokeText(count, x, y - CHECKPOINT.labelOffset);
	context.fillStyle = look.isCleared ? "#b9b9c2" : "#ffffff";
	context.fillText(count, x, y - CHECKPOINT.labelOffset);
	context.restore();
}
