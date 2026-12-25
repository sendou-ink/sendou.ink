import { createContext } from "solid-js";
import type * as TranslationDrafts from "./core/TranslationDrafts";
import type { TranslatableLanguage } from "./translate-constants";

/** The language being translated, for the pages below its layout. */
export const TranslateLanguageContext = createContext<{
	language: TranslatableLanguage;
	catalog: TranslationDrafts.Catalog;
}>();
