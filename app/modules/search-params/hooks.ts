import {
	type Location,
	type LocationChange,
	type NavigateOptions,
	useIsRouting,
	useLocation,
	useNavigate,
} from "@solidjs/router";
import { isServer } from "@solidjs/web";
import { isDeepEqual } from "remeda";
import {
	type Accessor,
	createMemo,
	createOptimistic,
	onSettled,
} from "solid-js";
import { clientOnlySearchState } from "~/glue/matches";
import { IS_DEV_BUILD } from "~/utils/dev-build";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "./search-params";
import * as SearchParams from "./search-params";

type AnyShape = Record<string, ParamDef<any>>;

interface SetSearchParamsOptions {
	replace?: boolean;
	preventScrollReset?: boolean;
	/** Overrides the write channel derived from the written params' `loader`: `false` refetches no loader. */
	loader?: boolean;
}

type SetSearchParams<Shape extends AnyShape> = (
	updates: Partial<SearchParamsValues<Shape>>,
	opts?: SetSearchParamsOptions,
) => void;

/**
 * Writes are merges (unmentioned params preserved, `resets` applied, defaults removed), done as one
 * navigation that refetches only the loaders reading a changed param, none when every written param is
 * `loader: false` (React Router's `history.replaceState`). While a navigation within the page is still
 * loading, the values already show its URL and later writes build on it.
 */
export function useSearchParamsTyped<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): [Accessor<SearchParamsValues<Shape>>, SetSearchParams<Shape>] {
	const values = useDecodedValues(definition, definition.keys);
	const setParams = useSetSearchParams(definition);

	return [values, setParams];
}

/** One param's value, updating only when its raw string value changes. */
export function useSearchParam<
	Shape extends AnyShape,
	K extends keyof Shape & string,
>(
	definition: SearchParamsDefinition<Shape>,
	key: K,
): [
	Accessor<SearchParamsValues<Shape>[K]>,
	(value: SearchParamsValues<Shape>[K], opts?: SetSearchParamsOptions) => void,
] {
	const values = useDecodedValues(definition, [key]);
	const setParams = useSetSearchParams(definition);

	const setValue = (
		value: SearchParamsValues<Shape>[K],
		opts?: SetSearchParamsOptions,
	) => {
		setParams({ [key]: value } as Partial<SearchParamsValues<Shape>>, opts);
	};

	return [() => values()[key], setValue];
}

/**
 * The values as the router's location has them, a write showing only once its navigation has loaded. A
 * `query()` fetching the page's data is keyed on these, which makes the fetch part of the navigation:
 * keyed on the values of {@link useSearchParamsTyped} it would start over for every write shown ahead.
 */
export function useLocationSearchParams<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): Accessor<SearchParamsValues<Shape>> {
	return useDecodedValues(
		definition,
		definition.keys,
		(location) => location.search,
	);
}

function useDecodedValues<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
	keys: string[],
	searchOf: (location: Location) => string = headedSearch,
): Accessor<SearchParamsValues<Shape>> {
	const location = useLocation();
	const relevantSearch = createMemo(() =>
		SearchParams.pickRelevantSearch(keys, searchOf(location)),
	);

	if (IS_DEV_BUILD) {
		onSettled(() => SearchParams.trackReaderForDevTools(definition));
	}

	return createMemo(
		() => definition.parse(new URLSearchParams(relevantSearch())),
		{ equals: isDeepEqual },
	);
}

function useSetSearchParams<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): SetSearchParams<Shape> {
	const navigate = useNavigate() as unknown as ComposingNavigator;
	const location = useLocation();
	const isRouting = isServer ? () => false : useIsRouting();

	return (updates, opts) => {
		const written = (search: string) => {
			const current = new URLSearchParams(search);
			const { next, navigationNeeded } = SearchParams.applyToSearchParams(
				definition,
				current,
				updates,
			);
			const queryString = next.toString();

			return {
				search: queryString ? `?${queryString}` : "",
				isChange: queryString !== current.toString(),
				navigationNeeded,
			};
		};

		const { pathname, hash } = window.location;
		const hasPendingNavigation = isRouting();
		const fromShown = written(window.location.search);
		if (!hasPendingNavigation && !fromShown.isChange) return;

		// marked as changing no loader data on top of a pending navigation, the loaders would not refetch for that one either
		const isLoaderWrite =
			(opts?.loader ?? fromShown.navigationNeeded) || hasPendingNavigation;
		let searchAfterWrite: string | undefined;
		navigate(
			// composed on where the router is heading, so a write made while an earlier one still loads builds on it
			(headed) => {
				const headedUrl = new URL(headed.value, window.location.origin);
				const isHeadedElsewhereOnPage =
					headedUrl.pathname === pathname &&
					headedUrl.search !== location.search;
				const search = isHeadedElsewhereOnPage
					? headedUrl.search
					: window.location.search;
				searchAfterWrite = written(search).search;

				return `${pathname}${searchAfterWrite}${hash}`;
			},
			{
				// xxx: react? check the logic
				// React's write of params no loader reads is a `history.replaceState`, whatever the options
				replace: isLoaderWrite ? (opts?.replace ?? true) : true,
				scroll: isLoaderWrite ? !(opts?.preventScrollReset ?? true) : false,
				state: isLoaderWrite ? undefined : clientOnlySearchState,
			},
		);
		if (searchAfterWrite !== undefined) {
			setWriteInFlight({ pathname, search: searchAfterWrite });
		}
	};
}

/** `navigate` taking a target composed on the location the router is heading to, as the router's own `setSearchParams` passes it. */
type ComposingNavigator = (
	to: (headed: LocationChange) => string,
	options?: Partial<NavigateOptions>,
) => void;

/**
 * Where the latest write is taking a page. An optimistic write: the values show it while the navigation
 * it was made with loads, and it is gone on its own once that lands. Never written on the server.
 */
const [writeInFlight, setWriteInFlight] = createOptimistic<{
	pathname: string;
	search: string;
} | null>(null);

/** The shown URL's search, or the one a still loading write is taking it to. */
function headedSearch(location: Location) {
	const write = writeInFlight();

	return write?.pathname === location.pathname ? write.search : location.search;
}
