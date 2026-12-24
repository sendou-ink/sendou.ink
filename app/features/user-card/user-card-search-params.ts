import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { isSameSitePath } from "~/utils/urls";

export const returnToSchema = v.nullable(
	v.pipe(v.string(), v.check(isSameSitePath)),
);

export const userCardEditSearchParams = SearchParams.define({
	returnTo: SP.param(returnToSchema),
});
