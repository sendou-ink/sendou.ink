import { type Accessor, createMemo } from "solid-js";
import type { CustomTheme } from "~/db/tables-json";
import { useMatches } from "~/glue/matches";

export interface MatchedCustomTheme {
	/** The root route's theme is the viewer's own, the others the user's or team's whose page it is. */
	isRoot: boolean;
	customTheme: CustomTheme | null | undefined;
}

/**
 * The custom themes of the matched routes, outermost first: the viewer's own (the root loader's) and that of the user
 * or team whose page it is (a loader's `customTheme`, or the `customTheme` of the route's `page()` entry).
 */
export function useMatchedCustomThemes(): Accessor<MatchedCustomTheme[]> {
	const matches = useMatches();

	return createMemo(() => {
		const themes = matches().map((match) => {
			const isRoot = match.id === "root";
			const readCustomTheme = match.info?.customTheme;
			if (!readCustomTheme) {
				const customTheme = (
					match.loaderData as { customTheme?: CustomTheme } | undefined
				)?.customTheme;

				return { isRoot, customTheme };
			}

			// the theme is no part of the page, a failed read (its 404) leaves it out
			return readCustomTheme(match.params).then(
				(customTheme) => ({ isRoot, customTheme }),
				() => ({ isRoot, customTheme: null }),
			);
		});

		// async only on a page reading its theme from a query, so other navigations don't wait on it
		return themes.some((theme) => theme instanceof Promise)
			? Promise.all(themes)
			: (themes as MatchedCustomTheme[]);
	});
}
