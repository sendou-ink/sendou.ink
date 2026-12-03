import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";

export const UPCOMING_MATCH_SORTS = [
	"playOrder",
	"eta",
	"closeness",
	"seedQuality",
] as const;

/** How the stream page's upcoming list is sorted and filtered. */
export const upcomingMatchesSearchParams = SearchParams.define({
	sort: SP.param(v.picklist(UPCOMING_MATCH_SORTS), {
		default: "playOrder",
		loader: false,
	}),
	/** A round's key or a whole bracket (`bracket-<idx>`), `null` for every round. */
	round: SP.param(v.nullable(v.pipe(v.string(), v.maxLength(50))), {
		loader: false,
	}),
	/** Team name search. */
	team: SP.param(v.pipe(v.string(), v.maxLength(100)), {
		default: "",
		loader: false,
	}),
	/** Far off matches shown too. */
	all: SP.param(v.boolean(), { default: false, loader: false }),
});
