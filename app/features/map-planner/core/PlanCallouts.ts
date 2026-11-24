/**
 * Callouts: the names players call a stage's places by, shown as labels over the map.
 * Taken from the community's callout images (see {@link CREDIT}), one file per stage in
 * `../callouts/`, loaded only for the stage shown. A callout can be limited to the modes
 * it applies in, e.g. a sponge that is only there in Splat Zones and Tower Control.
 * Framework-free.
 */

import * as v from "valibot";
import { modesShort } from "~/modules/in-game-lists/modes";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";

/** Who made the callouts, credited wherever they are shown. */
export const CREDIT = {
	// XXX: confirm the credit's name and link with the callout list's authors (the map planner epic's note has it as "to be filled in")
	name: "Squid School's Community Callouts List",
	url: "https://drive.google.com/drive/folders/1qJ2j1VtQnHWvJEqf0Qv0L0WiLHADV0Bv",
} as const;

/** The longest callout text the map tool takes. */
export const TEXT_MAX_LENGTH = 40;

const calloutSchema = v.strictObject({
	/** Lines separated by `\n`. */
	text: v.pipe(v.string(), v.minLength(1), v.maxLength(TEXT_MAX_LENGTH)),
	/** The label's centre in render pixels. */
	at: v.tuple([v.number(), v.number()]),
	/** The modes the callout applies in, every mode when left out. */
	modes: v.optional(v.pipe(v.array(v.picklist(modesShort)), v.minLength(1))),
});

/** A stage's file in `../callouts/`. */
export const CALLOUTS_SCHEMA = v.array(calloutSchema);

/** See {@link CALLOUTS_SCHEMA}. */
export type Callout = v.InferOutput<typeof calloutSchema>;

const calloutFiles = import.meta.glob<unknown>("../callouts/*.json", {
	import: "default",
});

/** Whether the stage has callouts to show. */
export function hasCallouts(stageId: StageId) {
	return `../callouts/${stageId}.json` in calloutFiles;
}

/** The stage's callouts, loaded only when asked for. None for a stage without any. */
export async function load(stageId: StageId): Promise<Callout[]> {
	const loadFile = calloutFiles[`../callouts/${stageId}.json`];
	if (!loadFile) return [];

	return v.parse(CALLOUTS_SCHEMA, await loadFile());
}

/** The callouts that apply in the mode. */
export function inMode(callouts: Callout[], mode: ModeShort) {
	return callouts.filter(
		(callout) => !callout.modes || callout.modes.includes(mode),
	);
}
