import { type Accessor, createMemo } from "solid-js";
import type { CustomTheme } from "~/db/tables-json";
import { useOwnCustomTheme } from "~/features/auth/core/user";
import { useMatches } from "~/modules/page-routes/matches";

const NO_THEMES: CustomTheme[] = [];

export interface MatchedCustomTheme {
	/** The viewer's own theme, the others being the user's or team's whose page it is. */
	isOwn: boolean;
	customTheme: CustomTheme | null | undefined;
}

/**
 * The custom themes the page shows, outermost first: the viewer's own and that of the user or team whose page it is
 * (the `customTheme` of the route's `page()` entry).
 */
export function useMatchedCustomThemes(): Accessor<MatchedCustomTheme[]> {
	const matches = useMatches();
	const ownCustomTheme = useOwnCustomTheme();

	const pageThemes = createMemo(() => {
		const themes = matches().flatMap((match) =>
			match.info?.customTheme
				? // the theme is no part of the page, a failed read (its 404) leaves it out
					[match.info.customTheme(match.params).catch(() => null)]
				: [],
		);

		// async only on a page having a theme, so other navigations don't wait on it
		return themes.length > 0 ? Promise.all(themes) : NO_THEMES;
	});

	return () => [
		{ isOwn: true, customTheme: ownCustomTheme() },
		...pageThemes().map((customTheme) => ({ isOwn: false, customTheme })),
	];
}
