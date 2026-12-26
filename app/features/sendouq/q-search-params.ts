import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";

export const qSearchParams = SearchParams.define({
	join: SP.param(v.nullable(v.string())),
});

export const qLookingSearchParams = SearchParams.define({
	preview: SP.param(v.boolean(), { default: false }),
	joining: SP.param(v.boolean(), { default: false }),
});
