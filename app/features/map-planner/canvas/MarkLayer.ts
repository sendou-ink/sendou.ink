/**
 * What stands on a map besides the stage (the spawners, the Rainmaker's
 * checkpoints and goals, the Clam Blitz baskets, sponges, bunkers and ink
 * rails), each kind of which can be hidden, drawn over the ink in the plan's
 * team colours: a sponge or a bunker without what the stage stands in front
 * of, the Rainmaker checkpoints of a team the plan has as cleared drawn shut,
 * the basket it has as open without its barrier. What each looks like is
 * `MapMarks`'s to say; the spawner's picture is `../spawner.png`, made from
 * the game's model. Plain Konva and DOM, no React.
 */
import Konva from "konva";
import * as MapMarks from "../core/MapMarks";
import type { Projection } from "../core/MapProjection";
import {
	MAP_SIZE,
	type PlanDocument,
	type Point,
	type TeamIndex,
} from "../core/PlanDocument";
import type * as PlanMap from "../core/PlanMap";
import spawnerUrl from "../spawner.png";
import type { BoardView } from "./BoardView";

/** Neighbouring pieces of a solid are drawn this much over each other, in map pixels, so no seam shows between them. */
const SEAM_OVERLAP = 0.4;

/** See {@link create}. */
export interface MarkLayer {
	/** The marks of the map shown and the map's projection, none for a map without. */
	setMarks: (marks: PlanMap.MapMark[], projection: Projection | null) => void;
	/** Shows or hides the marks, e.g. hidden with the map until the user picked one. */
	setShown: (shown: boolean) => void;
	/** Shows or hides the marks of one kind, e.g. the bunkers. Every kind starts shown. */
	setKindShown: (kind: PlanMap.MapMark["kind"], shown: boolean) => void;
	/** The id of the Rainmaker checkpoint at a map point (inside its ring), `null` when there is none, the marks are hidden or the mode isn't Rainmaker. */
	checkpointAt: (point: Point) => string | null;
	/** The team whose Clam Blitz basket is at a map point (inside its ring), `null` when there is none, the marks are hidden or the mode isn't Clam Blitz. */
	basketAt: (point: Point) => TeamIndex | null;
	/** Settles once the spawner's picture has loaded, or failed to. */
	ready: Promise<void>;
	destroy: () => void;
}

/** Adds the marks to `parent`, a layer over the ink. */
export function create({
	parent,
	view,
}: {
	parent: Konva.Layer;
	view: BoardView;
}): MarkLayer {
	let map: {
		marks: PlanMap.MapMark[];
		checkpointIds: Array<string | null>;
		projection: Projection;
	} | null = null;
	/** The shapes of the marks, worked out again only when the objective, the kinds shown or the map change. */
	let drawn: {
		objective: PlanDocument["objective"];
		marks: Array<{ shapes: MapMarks.MarkShape[]; hidden?: Point[][] }>;
	} | null = null;
	let isShown = true;
	const hiddenKinds = new Set<PlanMap.MapMark["kind"]>();

	const shapesFor = (objective: PlanDocument["objective"]) => {
		if (!map) return [];
		if (drawn?.objective !== objective) {
			const { projection } = map;
			const shown = map.marks.filter((mark) => !hiddenKinds.has(mark.kind));
			drawn = {
				objective,
				// rails last: they hang over what stands on the floor
				marks: [
					...shown.filter((mark) => mark.kind !== "rail"),
					...shown.filter((mark) => mark.kind === "rail"),
				].map((mark) => ({
					shapes: MapMarks.shapesOf(mark, projection, {
						isCleared:
							objective.mode === "RM" &&
							MapMarks.hasClearedCheckpoint(
								objective.clearedCheckpoints,
								mark.team,
							),
						isOpen:
							objective.mode === "CB" && objective.openBasket === mark.team,
					}),
					hidden: mark.hidden,
				})),
			};
		}
		return drawn.marks;
	};
	/** The mark of a kind whose ring a map point is in. */
	const reachedMark = (kind: PlanMap.MapMark["kind"], [x, y]: Point) =>
		map?.marks.findIndex((mark) => {
			if (mark.kind !== kind || hiddenKinds.has(kind)) return false;

			const { centre, radius } = MapMarks.reachOf(mark, map!.projection);
			return Math.hypot(centre[0] - x, centre[1] - y) <= radius;
		}) ?? -1;

	const spawner = new window.Image();
	const ready = new Promise<void>((resolve) => {
		spawner.onload = () => {
			parent.batchDraw();
			resolve();
		};
		spawner.onerror = () => resolve();
	});
	spawner.src = spawnerUrl;

	const drawPiece = (
		context: Konva.Context,
		piece: MapMarks.MarkShape,
		colours: string[],
	) => {
		if (piece.type === "spawner") {
			if (!spawner.complete || spawner.naturalHeight === 0) return;

			context.save();
			context.translate(piece.centre[0], piece.centre[1]);
			context.rotate(piece.turn);
			context.drawImage(
				spawner,
				-piece.radius,
				-piece.radius,
				piece.radius * 2,
				piece.radius * 2,
			);
			context.restore();
			return;
		}

		const colour = MapMarks.colourOf(piece.tone, colours);
		context.beginPath();
		if (piece.type === "polygon" || piece.type === "line") {
			tracePath(context, piece.points);
			if (piece.type === "polygon") context.closePath();
		} else {
			context.arc(
				piece.centre[0],
				piece.centre[1],
				piece.radius,
				0,
				Math.PI * 2,
				false,
			);
		}

		const isStrokeOnly = piece.type === "ring" || piece.type === "line";
		const edge = piece.type === "polygon" ? piece.edge : undefined;
		context.strokeStyle = edge ? MapMarks.colourOf(edge.tone, colours) : colour;
		context.lineWidth = isStrokeOnly
			? piece.width
			: (edge?.width ?? SEAM_OVERLAP);
		if (!isStrokeOnly) {
			context.fillStyle = colour;
			context.fill();
		}
		context.stroke();
	};

	const shape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			if (!isShown) return;

			const document = view.getDocument();
			const colours = document.teams.map((team) => team.color);
			context.lineJoin = "round";
			context.lineCap = "round";
			for (const { shapes, hidden } of shapesFor(document.objective)) {
				if (!hidden) {
					for (const piece of shapes) drawPiece(context, piece, colours);
					continue;
				}

				// drawn everywhere but where the stage stands in front of it
				context.save();
				context.beginPath();
				context.rect(0, 0, MAP_SIZE.width, MAP_SIZE.height);
				for (const line of hidden) {
					tracePath(context, line);
					context.closePath();
				}
				context.clip("evenodd");
				for (const piece of shapes) drawPiece(context, piece, colours);
				context.restore();
			}
		},
	});
	parent.add(shape);

	const unsubscribe = view.subscribe(
		({ document, previous, isTabSwitchFrame }) => {
			if (
				isTabSwitchFrame ||
				document.teams !== previous.teams ||
				document.objective !== previous.objective
			) {
				parent.batchDraw();
			}
		},
	);

	return {
		setMarks: (marks, projection) => {
			map = projection
				? { marks, checkpointIds: MapMarks.checkpointIds(marks), projection }
				: null;
			drawn = null;
			parent.batchDraw();
		},
		setShown: (shown) => {
			isShown = shown;
			parent.batchDraw();
		},
		setKindShown: (kind, shown) => {
			if (shown) {
				hiddenKinds.delete(kind);
			} else {
				hiddenKinds.add(kind);
			}
			drawn = null;
			parent.batchDraw();
		},
		checkpointAt: (point) => {
			if (!isShown || !map || view.getDocument().objective.mode !== "RM") {
				return null;
			}

			const index = reachedMark("checkpoint", point);
			return index < 0 ? null : map.checkpointIds[index];
		},
		basketAt: (point) => {
			if (!isShown || !map || view.getDocument().objective.mode !== "CB") {
				return null;
			}

			const index = reachedMark("basket", point);
			return index < 0 ? null : map.marks[index].team;
		},
		ready,
		destroy: () => {
			unsubscribe();
			shape.destroy();
		},
	};
}

function tracePath(context: Konva.Context, points: Point[]) {
	for (const [index, [x, y]] of points.entries()) {
		if (index === 0) {
			context.moveTo(x, y);
		} else {
			context.lineTo(x, y);
		}
	}
}
