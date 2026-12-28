import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import {
	divsBaseSchema,
	divsCodec,
	timeRangeCodec,
	timeRangeSchema,
} from "./scrims-filters-schemas";

/** The decoded values of {@link scrimsFiltersSearchParams}, for the query taking them. */
export const scrimsFiltersSearchParamsSchema = v.object({
	weekdayTimes: v.nullable(timeRangeSchema),
	weekendTimes: v.nullable(timeRangeSchema),
	divs: v.nullable(divsBaseSchema),
	useDefaults: v.boolean(),
	associationId: v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
});

const valueSchemas = scrimsFiltersSearchParamsSchema.entries;

/** The filters of the scrims page, what its posts and filters queries are called with. */
export const scrimsFiltersSearchParams = SearchParams.define({
	weekdayTimes: SP.custom(timeRangeCodec),
	weekendTimes: SP.custom(timeRangeCodec),
	divs: SP.custom(divsCodec),
	/** False once the user has edited the filters, making the URL win over their saved defaults. */
	useDefaults: SP.param(valueSchemas.useDefaults, { default: true }),
	/** Only posts whose visibility ever mentioned this association, not part of the saved default filters. */
	associationId: SP.param(valueSchemas.associationId),
});

export const scrimsSearchParams = SearchParams.define({
	...scrimsFiltersSearchParams.shape,
	pendingRequestPostId: SP.param(
		v.nullable(v.pipe(v.number(), v.integer(), v.gtValue(0))),
	),
});
