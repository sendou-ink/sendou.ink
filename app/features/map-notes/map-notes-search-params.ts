import { stageIds } from "~/modules/in-game-lists/stage-ids";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { numericEnum } from "~/utils/schema";

/** The stage whose notes of the logged in user are listed. */
export const mapNotesSearchParams = SearchParams.define({
	stage: SP.param(numericEnum(stageIds), {
		default: stageIds[0],
		loader: true,
	}),
});
