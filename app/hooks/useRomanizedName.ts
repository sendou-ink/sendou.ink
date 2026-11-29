import { useTranslation } from "react-i18next";
import * as Romaji from "~/modules/romaji/Romaji";

/** The romaji reading of a name written in Japanese kana, null when the site is in Japanese or the name has none. */
export function useRomanizedName(name: string) {
	const { i18n } = useTranslation();

	if (i18n.language === "ja") return null;

	return Romaji.romanizedName(name);
}
