import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { returnToSchema } from "./user-card-schemas";

export const userCardEditSearchParams = SearchParams.define({
	returnTo: SP.param(returnToSchema, { loader: false }),
});
