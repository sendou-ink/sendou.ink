/**
 * Where clams appear during a Clam Blitz game, shown on demand: a ringed dot
 * on each of the map's spawn points. Plain Konva, no Solid.
 */

import * as MapProjection from "../core/MapProjection";
import type { Point } from "../core/PlanDocument";
import type { BoardView } from "./BoardView";
import * as Konva from "./Konva";

/** A spawn point's dot and ring, sizes in map pixels. */
const SPAWN = {
	color: "#ff7a3d",
	edgeColor: "rgba(16, 16, 24, 0.8)",
	dotRadius: 3.5,
	ringRadius: 9,
	ringWidth: 2,
	edgeWidth: 1.2,
};

/** See {@link create}. */
export interface ClamLayer {
	/** World positions where clams appear on the map shown, and the map's projection. */
	setSpawns: (
		spawns: MapProjection.WorldPoint[],
		projection: MapProjection.Projection | null,
	) => void;
	/** Shows or hides the spawn points, which start hidden. */
	setSpawnsShown: (shown: boolean) => void;
	/** Hides them with the map, e.g. until the user picked one. */
	setShown: (shown: boolean) => void;
	destroy: () => void;
}

/** Adds the spawn points to `parent`, a layer over the ink. */
export function create({
	parent,
	view,
}: {
	parent: Konva.Layer;
	view: BoardView;
}): ClamLayer {
	let points: Point[] = [];
	let areSpawnsShown = false;
	let isShown = true;

	const shape = new Konva.Shape({
		listening: false,
		sceneFunc: (context) => {
			if (
				!isShown ||
				!areSpawnsShown ||
				view.getDocument().objective.mode !== "CB"
			) {
				return;
			}

			for (const [x, y] of points) {
				for (const [radius, isFilled] of [
					[SPAWN.ringRadius, false],
					[SPAWN.dotRadius, true],
				] as const) {
					context.beginPath();
					context.arc(x, y, radius, 0, Math.PI * 2, false);
					context.lineWidth =
						(isFilled ? 0 : SPAWN.ringWidth) + SPAWN.edgeWidth * 2;
					context.strokeStyle = SPAWN.edgeColor;
					context.stroke();
					if (isFilled) {
						context.fillStyle = SPAWN.color;
						context.fill();
					} else {
						context.lineWidth = SPAWN.ringWidth;
						context.strokeStyle = SPAWN.color;
						context.stroke();
					}
				}
			}
		},
	});
	parent.add(shape);

	const unsubscribe = view.subscribe(({ document, previous }) => {
		if (document.objective.mode !== previous.objective.mode) parent.batchDraw();
	});

	return {
		setSpawns: (spawns, projection) => {
			points = projection
				? spawns.map((spawn) => MapProjection.toRender(projection, spawn))
				: [];
			parent.batchDraw();
		},
		setSpawnsShown: (shown) => {
			areSpawnsShown = shown;
			parent.batchDraw();
		},
		setShown: (shown) => {
			isShown = shown;
			parent.batchDraw();
		},
		destroy: () => {
			unsubscribe();
			shape.destroy();
		},
	};
}
