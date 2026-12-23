import { type Accessor, createMemo } from "solid-js";
import type { CustomTheme } from "~/db/tables-json";
import { useOwnCustomTheme } from "~/features/auth/core/user";
import { useMatches } from "~/glue/matches";

export interface MatchedCustomTheme {
	/** The viewer's own theme, the others being the user's or team's whose page it is. */
	isOwn: boolean;
	customTheme: CustomTheme | null | undefined;
}

/**
 * The custom themes the page shows, outermost first: the viewer's own and that of the user or team whose page it is
 * (the `customTheme` of the route's `page()` entry, or its loader's).
 */
export function useMatchedCustomThemes(): Accessor<MatchedCustomTheme[]> {
	const matches = useMatches();
	const ownCustomTheme = useOwnCustomTheme();

	const pageThemes = createMemo(() => {
		const themes = matches().map((match) => {
			const readCustomTheme = match.info?.customTheme;
			if (!readCustomTheme) {
				return (match.loaderData as { customTheme?: CustomTheme } | undefined)
					?.customTheme;
			}

			// the theme is no part of the page, a failed read (its 404) leaves it out
			return readCustomTheme(match.params).catch(() => null);
		});

		// async only on a page reading its theme from a query, so other navigations don't wait on it
		return themes.some((theme) => theme instanceof Promise)
			? Promise.all(themes)
			: (themes as Array<CustomTheme | null | undefined>);
	});

	return () => [
		{ isOwn: true, customTheme: ownCustomTheme() },
		...pageThemes().map((customTheme) => ({ isOwn: false, customTheme })),
	];
}
