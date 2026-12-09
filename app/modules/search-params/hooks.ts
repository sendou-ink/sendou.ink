import * as React from "react";
import { useLocation, useNavigate } from "react-router";
import { useIsomorphicLayoutEffect } from "~/hooks/useIsomorphicLayoutEffect";
import { useLatestRef } from "~/hooks/useLatestRef";
import { IS_DEV_BUILD } from "~/utils/dev-build";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "./search-params";
import * as SearchParams from "./search-params";
import * as Store from "./store";

type AnyShape = Record<string, ParamDef<any>>;

interface SetSearchParamsOptions {
	replace?: boolean;
	preventScrollReset?: boolean;
	/** Overrides the write channel derived from the written params' `loader`. */
	loader?: boolean;
}

type SetSearchParams<Shape extends AnyShape> = (
	updates: Partial<SearchParamsValues<Shape>>,
	opts?: SetSearchParamsOptions,
) => void;

const InitialSearchContext = React.createContext<string | null>(null);

/** Initial search string for SSR and hydration. Mounted once in root; never updates so consumers don't rerender through it. */
export function SearchParamsProvider({
	children,
}: {
	children: React.ReactNode;
}) {
	const location = useLocation();
	const [initialSearch] = React.useState(location.search);

	return React.createElement(
		InitialSearchContext.Provider,
		{ value: initialSearch },
		children,
	);
}

/**
 * Writes are merges (unmentioned params preserved, `resets` applied, defaults removed). A batch with any
 * `loader: true` param goes through one navigation, otherwise `history.replaceState`; `{ loader: false }` forces the latter.
 * While that navigation loads, the values and later writes already build on its URL.
 */
export function useSearchParamsTyped<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): [SearchParamsValues<Shape>, SetSearchParams<Shape>] {
	const values = useDecodedValues(definition, definition.keys);
	const setParams = useSetSearchParams(definition);

	return [values, setParams];
}

/** Rerenders only when this one param's raw string value changes. */
export function useSearchParam<
	Shape extends AnyShape,
	K extends keyof Shape & string,
>(
	definition: SearchParamsDefinition<Shape>,
	key: K,
): [
	SearchParamsValues<Shape>[K],
	(value: SearchParamsValues<Shape>[K], opts?: SetSearchParamsOptions) => void,
] {
	const values = useDecodedValues(definition, [key]);
	const setParams = useSetSearchParams(definition);

	const setValue = React.useCallback(
		(value: SearchParamsValues<Shape>[K], opts?: SetSearchParamsOptions) => {
			setParams({ [key]: value } as Partial<SearchParamsValues<Shape>>, opts);
		},
		[setParams, key],
	);

	return [values[key], setValue];
}

function useDecodedValues<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
	keys: string[],
): SearchParamsValues<Shape> {
	const initialSearch = React.useContext(InitialSearchContext) ?? "";
	const { pathname } = useLocation();
	const lastSearchRef = React.useRef<string | null>(null);

	const relevantSearch = React.useSyncExternalStore(
		Store.subscribe,
		() => {
			// react-router pushes the next URL before rendering the next route, keep showing this route's params meanwhile
			if (
				lastSearchRef.current !== null &&
				!isSamePathname(window.location.pathname, pathname)
			) {
				return lastSearchRef.current;
			}

			return SearchParams.pickRelevantSearch(keys, currentSearch());
		},
		() => SearchParams.pickRelevantSearch(keys, initialSearch),
	);
	useIsomorphicLayoutEffect(() => {
		lastSearchRef.current = relevantSearch;
	});
	React.useEffect(() => {
		if (!IS_DEV_BUILD) return;

		return SearchParams.trackReaderForDevTools(definition);
	}, [definition]);

	return React.useMemo(
		() => definition.parse(new URLSearchParams(relevantSearch)),
		[definition, relevantSearch],
	);
}

function useSetSearchParams<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): SetSearchParams<Shape> {
	const navigate = useNavigate();
	const navigateRef = useLatestRef(navigate);

	return React.useCallback(
		(updates, opts) => {
			const { loader, ...navigateOptions } = opts ?? {};
			const current = new URLSearchParams(currentSearch());
			const { next, navigationNeeded } = SearchParams.applyToSearchParams(
				definition,
				current,
				updates,
			);

			const queryString = next.toString();
			if (queryString === current.toString()) return;

			const { pathname, hash } = window.location;
			const search = queryString ? `?${queryString}` : "";
			const url = `${pathname}${search}${hash}`;

			// a replaceState now would be overwritten when the pending navigation commits
			const hasPendingNavigation = Store.pendingSearch(pathname) !== null;
			if ((loader ?? navigationNeeded) || hasPendingNavigation) {
				const navigation = navigateRef.current(url, {
					replace: true,
					preventScrollReset: true,
					...navigateOptions,
				});
				Store.trackPendingNavigation(
					{ pathname, search },
					Promise.resolve(navigation),
				);
			} else {
				window.history.replaceState(window.history.state, "", url);
				Store.notify();
			}
		},
		[definition, navigateRef],
	);
}

/** The URL's search, or the one a write's still loading navigation is taking it to. */
function currentSearch() {
	return (
		Store.pendingSearch(window.location.pathname) ?? window.location.search
	);
}

function isSamePathname(a: string, b: string) {
	return (
		new URL(a, "http://localhost").pathname ===
		new URL(b, "http://localhost").pathname
	);
}
