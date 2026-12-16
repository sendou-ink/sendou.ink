/**
 * Map notes: a map planner plan saved with a text written for each of its tabs, to be found later
 * by the maps its tabs are of. Every tab is kept as a plan of its own. What the planner sends when
 * saving and what the server keeps of that. Framework-free.
 */

import {
	type Plan,
	type PlanDocument,
	type PlanTab,
	SLOTS_PER_TEAM,
} from "~/features/map-planner/core/PlanDocument";
import * as PlanEncoding from "~/features/map-planner/core/PlanEncoding";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import { MAP_NOTE } from "../map-notes-constants";
import type { MapNoteVisibilityType, MapNoteWeapons } from "../map-notes-types";

/** Who besides its author sees a note, a `"TEAM"` one shared with the team of `teamId`. */
export type Visibility =
	| { type: Exclude<MapNoteVisibilityType, "TEAM"> }
	| { type: "TEAM"; teamId: number };

/** One tab of a note as the planner sends it to be saved. */
export interface MapNoteTabDraft {
	/** The tab as a plan of its own, `PlanEncoding.encode` text. */
	plan: string;
	text: string | null;
}

/** What is kept of a tab of a saved note: the draft and what it is found by. */
export interface MapNoteTabContent extends MapNoteTabDraft {
	stageId: StageId;
	mode: ModeShort;
	weapons: MapNoteWeapons;
	/** The tab's name, `null` for a tab without one. */
	title: string | null;
}

/** The tabs of the note the plan is saved as, in tab order, each with the text written for it (by tab id). */
export function draftsOf(
	plan: Plan,
	texts: Record<string, string>,
): MapNoteTabDraft[] {
	return plan.tabs.map((tab) => ({
		plan: PlanEncoding.encode({ tabs: [tab] }),
		text: texts[tab.id]?.trim() || null,
	}));
}

/** Whether the draft is small enough to be saved. */
export function fits(draft: MapNoteTabDraft) {
	return (
		draft.plan.length <= MAP_NOTE.PLAN_MAX_LENGTH &&
		(draft.text?.length ?? 0) <= MAP_NOTE.TEXT_MAX_LENGTH
	);
}

/**
 * What to keep of a draft, its plan encoded anew. `null` when it isn't one tab of a plan this code
 * reads, or the tab's map is blank: a note is found by its stage.
 */
export function contentOf(draft: MapNoteTabDraft): MapNoteTabContent | null {
	const tab = tabOf(draft.plan);
	if (!tab || tab.board.stageId === null) return null;

	return {
		stageId: tab.board.stageId,
		mode: tab.board.objective.mode,
		weapons: weaponsOf(tab.board),
		title: tab.name || null,
		plan: PlanEncoding.encode({ tabs: [tab] }),
		text: draft.text,
	};
}

/** The note's tabs (their `plan` texts) back as one plan, leaving out those it can't read. `null` when none is left. */
export function planOf(encodedPlans: string[]): Plan | null {
	const tabs = encodedPlans.flatMap((encodedPlan) => {
		const tab = tabOf(encodedPlan);
		return tab ? [tab] : [];
	});
	if (tabs.length === 0) return null;

	return { tabs };
}

/**
 * The tab a note's tab was saved from, `null` when its plan isn't one tab of a plan this code reads.
 * @internal
 */
export function tabOf(encodedPlan: string): PlanTab | null {
	const decoded = PlanEncoding.decode(encodedPlan);
	if (!decoded.ok || decoded.plan.tabs.length !== 1) return null;

	return decoded.plan.tabs[0];
}

function weaponsOf(board: PlanDocument): MapNoteWeapons {
	const weaponIds = (slots: PlanDocument["slots"]) =>
		slots.flatMap((player) => (player ? [player.weaponId] : []));

	return [
		weaponIds(board.slots.slice(0, SLOTS_PER_TEAM)),
		weaponIds(board.slots.slice(SLOTS_PER_TEAM)),
	];
}
