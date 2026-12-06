import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";

const MATCH_PAGE_TABS = [
	"rosters",
	"schedule",
	"action",
	"notes",
	"result",
	"stats",
	"leaderboard",
	"admin",
] as const;

export const matchPageSearchParams = SearchParams.define({
	tab: SP.param(v.nullable(v.picklist(MATCH_PAGE_TABS)), { loader: false }),
});
