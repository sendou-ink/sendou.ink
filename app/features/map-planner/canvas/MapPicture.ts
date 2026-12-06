/**
 * A map as the planner draws it for an untouched plan, as an image: for the
 * page that shows every map a build wrote. Mounts a planner canvas off screen
 * just long enough to export it. Plain DOM, no React.
 */
import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanMap from "../core/PlanMap";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTools from "../core/PlanTools";
import * as PlanCanvas from "./PlanCanvas";

/** What is shown on top of the map and its marks. */
export interface MapPictureOverlays {
	/** Team A's ink all over the map, which shows what ink sticks to. */
	isInked: boolean;
	/** The Rainmaker count of a team's carrier, on a Rainmaker map: before the team has broken a checkpoint, or after, with the checkpoints cleared. */
	rainmakerCount: {
		team: PlanDocument.TeamIndex;
		isCheckpointBroken: boolean;
	} | null;
	/** Where clams appear, on a Clam Blitz map. */
	areClamSpawnsShown: boolean;
}

/** The map's picture as a PNG the size of its part of the render, see `PlanMap.boundsOf`. */
export async function render(
	key: PlanMap.MapKey,
	{ isInked, rainmakerCount, areClamSpawnsShown }: MapPictureOverlays,
): Promise<Blob> {
	const map = PlanMap.parseKey(key);
	if (!map) throw new Error(`No map ${key}`);

	const empty = PlanDocument.empty(map);
	const document: PlanDocument.PlanDocument = {
		...empty,
		...(map.variant ? { variant: map.variant } : {}),
		ink: isInked ? empty.ink.map(() => 1) : empty.ink,
		objective:
			empty.objective.mode === "RM" && rainmakerCount?.isCheckpointBroken
				? {
						...empty.objective,
						// a team breaks the other team's checkpoints
						clearedCheckpoints: [`${rainmakerCount.team === 0 ? 1 : 0}-0`],
					}
				: empty.objective,
	};
	const container = window.document.createElement("div");
	Object.assign(container.style, {
		position: "fixed",
		left: "-10000px",
		width: "320px",
		height: "180px",
	});
	window.document.body.append(container);
	const canvas = PlanCanvas.create({
		container,
		editor: PlanEditor.create(document),
		selection: PlanSelection.create(),
		tools: PlanTools.create(),
		onContextMenu: () => {},
	});

	try {
		canvas.setRainmakerCountTeam(rainmakerCount?.team ?? null);
		canvas.setClamSpawnsShown(areClamSpawnsShown);
		return await canvas.exportImage();
	} finally {
		canvas.destroy();
		container.remove();
	}
}
