import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { SITE_HELPDESK_CATEGORIES } from "./helpdesk-constants";

/** The step of the new post flow: read before asking (when the helpdesk has a note to read), then the category, then the category's form (or the user to report). */
export const helpdeskNewSearchParams = SearchParams.define({
	step: SP.param(v.picklist(["READ", "CATEGORY", "REPORT_USER"]), {
		default: "READ",
		loader: true,
	}),
	/** The category whose form is shown, overriding `step`. */
	category: SP.param(v.nullable(v.picklist(SITE_HELPDESK_CATEGORIES)), {
		loader: true,
	}),
});
