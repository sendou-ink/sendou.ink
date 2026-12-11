// twin-of: useChangeLanguage.ts@888c160d16a1
import { type Accessor, createEffect } from "solid-js";
import type { GameLanguageCode, LanguageCode } from "~/modules/i18n/config";

/**
 * Reloads the page when the root loader's languages stop matching the ones the page was loaded in: the
 * client is compiled per site language and loads in-game names in the game language once (see
 * `vite-i18n-plugin.ts`), so a language change needs the matching client.
 */
export function useChangeLanguage(languages: {
	locale: Accessor<LanguageCode>;
	gameLanguage: Accessor<GameLanguageCode>;
}) {
	let loaded:
		| { locale: LanguageCode; gameLanguage: GameLanguageCode }
		| undefined;

	createEffect(
		() => ({
			locale: languages.locale(),
			gameLanguage: languages.gameLanguage(),
		}),
		(current) => {
			if (!loaded) {
				loaded = current;
				return;
			}
			if (
				current.locale === loaded.locale &&
				current.gameLanguage === loaded.gameLanguage
			) {
				return;
			}

			window.location.reload();
		},
	);
}
