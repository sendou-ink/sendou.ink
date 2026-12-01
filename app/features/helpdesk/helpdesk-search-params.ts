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

/** A helpdesk inbox: the status tab, the category filter and the post shown beside the list. */
export const helpdeskInboxSearchParams = SearchParams.define({
	// a new list shows its own first post rather than keeping one it may not have
	status: SP.param(v.picklist(["OPEN", "ASSIGNED", "RESOLVED"]), {
		default: "OPEN",
		resets: ["post"],
		loader: true,
	}),
	category: SP.param(v.nullable(v.picklist(SITE_HELPDESK_CATEGORIES)), {
		resets: ["post"],
		loader: true,
	}),
	post: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1))), {
		loader: true,
	}),
});
