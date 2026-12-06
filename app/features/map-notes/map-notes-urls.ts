import type { StageId } from "~/modules/in-game-lists/types";
import { mapNotesSearchParams } from "./map-notes-search-params";

/** Resource route of the logged in user's notes. */
export const MAP_NOTES_URL = "/map-notes";

/** Path listing the logged in user's notes of a stage. */
export function mapNotesPath(stageId: StageId) {
	return mapNotesSearchParams.href(MAP_NOTES_URL, { stage: stageId });
}
