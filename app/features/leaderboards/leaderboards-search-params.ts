import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { LEADERBOARD_TYPES } from "./leaderboards-constants";

/** The decoded values of {@link leaderboardsSearchParams}, for the queries taking them. */
export const leaderboardsSearchParamsSchema = v.object({
	type: v.picklist(LEADERBOARD_TYPES),
	season: v.nullable(v.pipe(v.number(), v.integer())),
});

const valueSchemas = leaderboardsSearchParamsSchema.entries;

export const leaderboardsSearchParams = SearchParams.define({
	type: SP.param(valueSchemas.type, {
		default: LEADERBOARD_TYPES[0],
		loader: true,
	}),
	season: SP.param(valueSchemas.season, { loader: true }),
});
