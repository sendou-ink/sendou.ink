import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { isSameSitePath } from "~/utils/urls";
import { SETTINGS_TAB_SLUGS } from "./settings-constants";

export const returnToSchema = v.nullable(
	v.pipe(v.string(), v.check(isSameSitePath)),
);

export const settingsSearchParams = SearchParams.define({
	/** `null` is the default tab, on narrow screens the menu of them. */
	tab: SP.param(v.nullable(v.picklist(SETTINGS_TAB_SLUGS)), {
		resets: ["returnTo"],
	}),
	/** Where saving the user card goes. */
	returnTo: SP.param(returnToSchema),
});
