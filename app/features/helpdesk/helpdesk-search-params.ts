import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { HELPDESK_CATEGORIES } from "./helpdesk-constants";

/** The step of the new post flow: the category, then the category's form (or the user to report). A helpdesk's note to read comes first until read, whatever the step. */
export const helpdeskNewSearchParams = SearchParams.define({
	step: SP.param(v.picklist(["CATEGORY", "REPORT_USER"]), {
		default: "CATEGORY",
		loader: true,
	}),
	/** The category whose form is shown, overriding `step`. A category the helpdesk doesn't offer shows the picker. */
	category: SP.param(v.nullable(v.picklist(HELPDESK_CATEGORIES)), {
		loader: true,
	}),
});

/** A helpdesk inbox: the status tab, the category filter, the page of the Resolved tab and the post shown beside the list. */
export const helpdeskInboxSearchParams = SearchParams.define({
	// a new list shows its own first post rather than keeping one it may not have
	status: SP.param(v.picklist(["OPEN", "ASSIGNED", "RESOLVED"]), {
		default: "OPEN",
		resets: ["post", "page"],
		loader: true,
	}),
	category: SP.param(v.nullable(v.picklist(HELPDESK_CATEGORIES)), {
		resets: ["post", "page"],
		loader: true,
	}),
	page: SP.page({ resets: ["post"] }),
	post: SP.param(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1))), {
		loader: true,
	}),
});
