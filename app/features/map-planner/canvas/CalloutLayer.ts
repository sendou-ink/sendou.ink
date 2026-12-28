/**
 * The stage's callouts as labels over everything on the map, shown on
 * demand: white on a black outline like the community's callout images,
 * growing with the zoom between a smallest and a largest size on screen.
 * Loads a stage's callouts when they are first shown. Plain Konva, no Solid.
 */

import type { StageId } from "~/modules/in-game-lists/types";
import * as PlanCallouts from "../core/PlanCallouts";
import type { PlanEditor } from "../core/PlanEditor";
import { TEXT_FONT_FAMILY, TEXT_FONT_WEIGHT } from "./DrawingLook";
import * as Konva from "./Konva";

/** Font size in map coordinates, and the screen sizes it stays between whatever the zoom. */
const FONT_SIZE = 13;
const FONT_SIZE_ON_SCREEN = { min: 10, max: 20 } as const;
const LINE_HEIGHT = 1.1;
/** The outline's width as a share of the font size. */
const OUTLINE_WIDTH = 0.28;

/** See {@link create}. */
export interface CalloutLayer {
	setShown: (shown: boolean) => void;
	/** Settles once the callouts to show have loaded, or failed to. */
	ready: () => Promise<void>;
	destroy: () => void;
}

/** Adds the callouts of the plan's stage and mode to `parent`, hidden until {@link CalloutLayer.setShown}. */
export function create({
	parent,
	editor,
}: {
	parent: Konva.Layer;
	editor: PlanEditor;
}): CalloutLayer {
	let isShown = false;
	let isDestroyed = false;
	let loaded: { stageId: StageId; callouts: PlanCallouts.Callout[] } | null =
		null;
	let loading: { stageId: StageId; promise: Promise<void> } | null = null;

	const shape = new Konva.Shape({
		listening: false,
		visible: false,
		sceneFunc: (context) => {
			const document = editor.getDocument();
			if (loaded?.stageId !== document.stageId) return;

			const scale = shape.getAbsoluteScale().x;
			const fontSize =
				Math.min(
					Math.max(FONT_SIZE * scale, FONT_SIZE_ON_SCREEN.min),
					FONT_SIZE_ON_SCREEN.max,
				) / scale;
			context.font = `${TEXT_FONT_WEIGHT} ${fontSize}px ${TEXT_FONT_FAMILY}`;
			context.textAlign = "center";
			context.textBaseline = "middle";
			context.lineJoin = "round";
			context.lineWidth = fontSize * OUTLINE_WIDTH;
			context.strokeStyle = "#000";
			context.fillStyle = "#fff";
			for (const callout of PlanCallouts.inMode(
				loaded.callouts,
				document.objective.mode,
			)) {
				const lines = callout.text.split("\n");
				for (const [index, line] of lines.entries()) {
					const y =
						callout.at[1] +
						(index - (lines.length - 1) / 2) * fontSize * LINE_HEIGHT;
					context.strokeText(line, callout.at[0], y);
					context.fillText(line, callout.at[0], y);
				}
			}
		},
	});
	parent.add(shape);

	const load = () => {
		const stageId = editor.getDocument().stageId;
		if (
			stageId === null ||
			loaded?.stageId === stageId ||
			loading?.stageId === stageId
		) {
			return;
		}

		const promise = PlanCallouts.load(stageId)
			.catch(() => [])
			.then((callouts) => {
				if (isDestroyed || editor.getDocument().stageId !== stageId) return;

				loaded = { stageId, callouts };
				parent.batchDraw();
			});
		loading = { stageId, promise };
	};

	const render = () => {
		if (isShown) load();
		parent.batchDraw();
	};
	const unsubscribe = editor.subscribe(({ document, previous }) => {
		if (
			document.stageId !== previous.stageId ||
			document.objective.mode !== previous.objective.mode
		) {
			render();
		}
	});

	return {
		setShown: (shown) => {
			isShown = shown;
			shape.visible(shown);
			render();
		},
		ready: () =>
			isShown ? (loading?.promise ?? Promise.resolve()) : Promise.resolve(),
		destroy: () => {
			isDestroyed = true;
			unsubscribe();
			shape.destroy();
		},
	};
}
