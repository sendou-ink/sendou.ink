// twin-of: useRomanizedName.ts@858fe724b508
import type { Accessor } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as Romaji from "~/modules/romaji/Romaji";

/** The romaji reading of a name written in Japanese kana, null when the site is in Japanese or the name has none. */
export function useRomanizedName(
	name: Accessor<string>,
): Accessor<string | null> {
	const { i18n } = useTranslation();

	return () => {
		if (i18n.language === "ja") return null;

		return Romaji.romanizedName(name());
	};
}
