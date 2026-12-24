import { query } from "@solidjs/router";
import * as v from "valibot";
import type { SearchParamsValues } from "~/modules/search-params/search-params";
import {
	badRequest,
	paginateQueryItems,
	parseParams,
} from "~/utils/remix.server";
import { translatePage } from "~/utils/urls";
import * as TranslationCatalog from "../core/TranslationCatalog.server";
import * as TranslationEntries from "../core/TranslationEntries.server";
import * as TranslationUnits from "../core/TranslationUnits";
import { TRANSLATE } from "../translate-constants";
import { translateLanguageParamsSchema } from "../translate-schemas";
import {
	translateLanguageSearchParams,
	translateLanguageSearchParamsSchema,
} from "../translate-search-params";

/** The languages of `/translate`, each with how much of the site is translated to it. */
export const translatableLanguages = query(async () => {
	"use server";

	return TranslationCatalog.progressByLanguage();
}, "translatableLanguages");

/** The language of `/translate/:language`: its translation progress, as a whole and by namespace. */
export const languageTranslationProgress = query(
	async (languageCode: string) => {
		"use server";

		const language = parsedLanguage(languageCode);
		const units = TranslationCatalog.units(language);
		const translations = TranslationCatalog.translations(language);

		return {
			language,
			progress: TranslationUnits.progress(units, translations),
			namespaces: TranslationEntries.namespaceSummaries(units, translations),
		};
	},
	"languageTranslationProgress",
);

/** Every translation of the language, which the browser checks the translator's drafts against. */
export const translationCatalog = query(async (languageCode: string) => {
	"use server";

	const language = parsedLanguage(languageCode);

	return {
		language,
		english: TranslationCatalog.english(),
		translations: TranslationCatalog.translations(language),
		inherited: TranslationCatalog.inherited(language),
	};
}, "translationCatalog");

/**
 * A page of the language's texts matching the filters of the page's {@link translateLanguageSearchParams}. A page
 * past the last redirects to the last.
 */
export const translationEntries = query(
	async (
		languageCode: string,
		searchParams: SearchParamsValues<
			typeof translateLanguageSearchParams.shape
		>,
	) => {
		"use server";

		const language = parsedLanguage(languageCode);
		const parsedSearchParams = v.safeParse(
			translateLanguageSearchParamsSchema,
			searchParams,
		);
		if (!parsedSearchParams.success) badRequest();
		const { page, namespace, status, search } = parsedSearchParams.output;

		const translations = TranslationCatalog.translations(language);

		// drafts live in the browser, it lists them on its own
		const filtered =
			status === "drafts"
				? []
				: TranslationUnits.filter({
						units: TranslationCatalog.units(language),
						translations,
						namespace,
						search,
					}).filter(
						(unit) =>
							status === "all" ||
							TranslationUnits.isTranslated(unit, translations) ===
								(status === "translated"),
					);

		const { items, ...pagination } = paginateQueryItems({
			page,
			pageSize: TRANSLATE.PAGE_SIZE,
			items: filtered,
			pageHref: (lastPage) =>
				translateLanguageSearchParams.href(translatePage(language), {
					...parsedSearchParams.output,
					page: lastPage,
				}),
		});

		return {
			entries: items.map((unit) =>
				TranslationEntries.toEntry(unit, translations),
			),
			...pagination,
		};
	},
	"translationEntries",
);

function parsedLanguage(language: string) {
	return parseParams({
		params: { language },
		schema: translateLanguageParamsSchema,
	}).language;
}
