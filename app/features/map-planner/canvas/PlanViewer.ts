/**
 * A plan to look at with no planner around it, e.g. a map note on the match page: the tab its
 * playback shows drawn in a container, a switch between tabs animated as in the planner. The
 * canvas is only there while the container is on screen. Plain Konva and DOM, no React.
 */

import * as PlanDocument from "../core/PlanDocument";
import * as PlanEditor from "../core/PlanEditor";
import * as PlanEncoding from "../core/PlanEncoding";
import type { PlanPlayback } from "../core/PlanPlayback";
import * as PlanSelection from "../core/PlanSelection";
import * as PlanTools from "../core/PlanTools";
import * as PlanCanvas from "./PlanCanvas";

/** How far off screen the canvas is already there, so it is drawn by the time it scrolls in. */
const ON_SCREEN_MARGIN = "25%";

/** See {@link create}. */
export interface PlanViewer {
	/** Removes the canvas from the page and leaves the playback waiting. */
	destroy: () => void;
}

/**
 * Shows the tabs of the plans (`PlanEncoding.encode` texts), one plan's after another's, in
 * `container`, following the playback, which is told when the container is on screen. Throws when
 * a plan can't be read. A user who asked for reduced motion gets the first tab held instead of a
 * playback.
 */
export function create({
	container,
	plans,
	playback,
}: {
	container: HTMLDivElement;
	plans: string[];
	playback: PlanPlayback;
}): PlanViewer {
	const tabs = plans.flatMap((plan) => {
		const decoded = PlanEncoding.decode(plan);
		if (!decoded.ok) throw new Error(`Unreadable plan: ${decoded.error}`);

		return decoded.plan.tabs.map((tab) => ({
			...tab,
			id: PlanDocument.newId(),
		}));
	});
	const editor = PlanEditor.create({ tabs });
	let canvas: PlanCanvas.PlanCanvas | null = null;

	const showTab = () => {
		const tab = tabs[playback.getState().tabIndex];
		if (tab) editor.setActiveTab(tab.id);
	};
	const unsubscribe = playback.subscribe(showTab);
	showTab();

	if (
		playback.getState().isPlaying &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	) {
		playback.hold(playback.getState().tabIndex);
	}

	const observer = new IntersectionObserver(
		(entries) => {
			const isOnScreen = entries.at(-1)?.isIntersecting ?? false;
			if (isOnScreen && !canvas) {
				canvas = PlanCanvas.create({
					container,
					editor,
					selection: PlanSelection.create(),
					tools: PlanTools.create(),
					isInteractive: false,
					onContextMenu: () => {},
				});
			} else if (!isOnScreen && canvas) {
				canvas.destroy();
				canvas = null;
			}
			playback.setOnScreen(isOnScreen);
		},
		{ rootMargin: ON_SCREEN_MARGIN },
	);
	observer.observe(container);

	return {
		destroy: () => {
			observer.disconnect();
			unsubscribe();
			playback.setOnScreen(false);
			canvas?.destroy();
			canvas = null;
		},
	};
}
