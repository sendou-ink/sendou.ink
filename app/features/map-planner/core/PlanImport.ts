/**
 * Cross-tab handoff of a plan into the planner: the source tab stashes the
 * plan in localStorage under a fresh key, then opens the planner with
 * ?import=<key> (plus the stage and mode its header shows). Claimed plans are removed; unclaimed leftovers (blocked
 * popup) are swept by key age next time.
 */
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import * as PersistedState from "~/modules/persisted-state/persisted-state";
import { PLANNER_URL } from "~/utils/urls";
import { importedPlansPersisted } from "../plans-persisted";
import { tldrawPlansSearchParams } from "../plans-search-params";

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export interface ImportedPlan {
	/** the canvas background, as a data URL so the saved plan outlives the page */
	background: string;
	/** main weapons placed beside the background */
	allies: MainWeaponId[];
	/** main weapons placed beside the background, outlined */
	enemies: MainWeaponId[];
}

/** Claims by key, so a remount claiming again gets the same plan. */
const claims = new Map<string, ImportedPlan | null>();

/**
 * Opens the planner in a new tab with the plan set up on its canvas, replacing
 * what was there. Call from a user gesture. Rejects, opening nothing, when the
 * plan can't be stashed (e.g. storage full).
 */
// XXX: give the handoff a target in the new planner before the tldraw one is deleted, the scanner's coach view (`openInPlanner` of CoachView.tsx) opens its map frame and weapons through this
export async function openInNewTab({
	background,
	allies,
	enemies,
	stageId,
	mode,
}: Omit<ImportedPlan, "background"> & {
	background: Blob;
	/** shown in the planner's header, null when unknown */
	stageId: StageId | null;
	mode: ModeShort | null;
}): Promise<void> {
	const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	const plan: ImportedPlan = {
		background: await blobToDataUrl(background),
		allies,
		enemies,
	};

	sweepStale();
	if (!PersistedState.writeMapEntry(importedPlansPersisted, key, plan)) {
		PersistedState.removeMapEntry(importedPlansPersisted, key);
		throw new Error("Couldn't stash the plan");
	}

	window.open(
		tldrawPlansSearchParams.href(PLANNER_URL, {
			import: key,
			...(stageId !== null ? { stage: stageId } : {}),
			...(mode !== null ? { mode } : {}),
		}),
		"_blank",
		"noopener",
	);
}

/** Takes (and removes) the plan stashed under `key`. Null when there's none. */
export function claim(key: string): ImportedPlan | null {
	if (claims.has(key)) return claims.get(key)!;

	const plan = PersistedState.readMap(importedPlansPersisted)[key] ?? null;
	PersistedState.removeMapEntry(importedPlansPersisted, key);

	claims.set(key, plan);
	return plan;
}

function sweepStale() {
	const staleBefore = Date.now() - STALE_AFTER_MS;
	for (const key of Object.keys(
		PersistedState.readMap(importedPlansPersisted),
	)) {
		const stashedAt = Number(key.split("-")[0]);
		if (stashedAt < staleBefore) {
			PersistedState.removeMapEntry(importedPlansPersisted, key);
		}
	}
}

function blobToDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result as string);
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}
