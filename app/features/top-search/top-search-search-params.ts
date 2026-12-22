import * as v from "valibot";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";

const MAX_PAGE = 10;

/** The decoded values of {@link topSearchSearchParams}, for the query taking them. */
export const topSearchSearchParamsSchema = v.object({
	mode: v.picklist(rankedModesShort),
	region: v.picklist(["WEST", "JPN"]),
	month: v.nullable(
		v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(12)),
	),
	year: v.nullable(v.pipe(v.number(), v.integer(), v.minValue(2023))),
	page: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_PAGE)),
});

const valueSchemas = topSearchSearchParamsSchema.entries;

export const topSearchSearchParams = SearchParams.define({
	mode: SP.param(valueSchemas.mode, {
		default: "SZ",
		loader: true,
		resets: ["page"],
	}),
	region: SP.param(valueSchemas.region, {
		default: "WEST",
		loader: true,
		resets: ["page"],
	}),
	month: SP.param(valueSchemas.month, { loader: true, resets: ["page"] }),
	year: SP.param(valueSchemas.year, { loader: true, resets: ["page"] }),
	page: SP.page({ max: MAX_PAGE }),
});
