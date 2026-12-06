import type { Tables } from "~/db/tables";
import type { ModeShort, RankedModeShort } from "~/modules/in-game-lists/types";
import { PLACEMENTS_PAGE_SIZE } from "./top-search-constants";
import { topSearchSearchParams } from "./top-search-search-params";

/** The Top 500 leaderboard; given a `rank`, opened on the page that rank is on. */
export const topSearchPage = (args?: {
	month: number;
	year: number;
	mode: ModeShort;
	region: Tables["XRankPlacement"]["region"];
	rank?: number;
}) =>
	args
		? topSearchSearchParams.href("/xsearch", {
				month: args.month,
				year: args.year,
				mode: args.mode as RankedModeShort,
				region: args.region,
				...(args.rank
					? { page: Math.ceil(args.rank / PLACEMENTS_PAGE_SIZE) }
					: {}),
			})
		: "/xsearch";

export const topSearchPlayerPage = (playerId: number) =>
	`${topSearchPage()}/player/${playerId}`;
