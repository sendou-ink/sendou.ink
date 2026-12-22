import * as v from "valibot";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import { TRANSLATION_STATUSES } from "./translate-constants";

/** The decoded values of {@link translateLanguageSearchParams}, for the query taking them. */
export const translateLanguageSearchParamsSchema = v.object({
	page: v.pipe(v.number(), v.integer(), v.minValue(1)),
	namespace: v.nullable(v.pipe(v.string(), v.maxLength(100))),
	status: v.picklist(TRANSLATION_STATUSES),
	search: v.pipe(v.string(), v.maxLength(100)),
});

const valueSchemas = translateLanguageSearchParamsSchema.entries;

export const translateLanguageSearchParams = SearchParams.define({
	page: SP.page(),
	namespace: SP.param(valueSchemas.namespace, {
		loader: true,
		resets: ["page"],
	}),
	status: SP.param(valueSchemas.status, {
		default: "untranslated",
		loader: true,
		resets: ["page"],
	}),
	search: SP.param(valueSchemas.search, {
		default: "",
		loader: true,
		resets: ["page"],
	}),
});
