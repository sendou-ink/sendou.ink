import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";

export const logInAsSearchParams = SearchParams.define({
	/** `null` stops impersonating. */
	userId: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)))),
	returnTo: SP.param(v.nullable(v.pipe(v.string(), v.startsWith("/")))),
});
