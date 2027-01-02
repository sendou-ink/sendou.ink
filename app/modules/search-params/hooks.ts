import {
	type Location,
	type LocationChange,
	type NavigateOptions,
	useBeforeLeave,
	useIsRouting,
	useLocation,
	useNavigate,
} from "@solidjs/router";
import { isServer } from "@solidjs/web";
import {
	type Accessor,
	createMemo,
	createOptimistic,
	createStore,
	onSettled,
	type Store,
	snapshot,
	untrack,
} from "solid-js";
import { isDeepEqual } from "~/utils/deep-equal";
import { IS_DEV_BUILD } from "~/utils/dev-build";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "./search-params";
import * as SearchParams from "./search-params";

type AnyShape = Record<string, ParamDef<any>>;

/** Least time between two URL writes of a {@link useSearchParamsStore}: browsers throttle `history.replaceState` (Safari throws past ~100 calls in 10 seconds). */
const STORE_URL_WRITE_INTERVAL_MS = 250;

interface SetSearchParamsOptions {
	replace?: boolean;
	preventScrollReset?: boolean;
}

type SetSearchParams<Shape extends AnyShape> = (
	updates: Partial<SearchParamsValues<Shape>>,
	opts?: SetSearchParamsOptions,
) => void;

type SetSearchParamsStore<Shape extends AnyShape> = (
	update: (draft: SearchParamsValues<Shape>) => void,
	opts?: {
		/** `false` changes only the store, e.g. for the in-between states of a drag; the next write carries them. */
		writeUrl?: boolean;
	},
) => void;

/**
 * Writes are merges (unmentioned params preserved, `resets` applied, defaults removed), done as one
 * navigation, which replaces the history entry and keeps the scroll position unless told otherwise. A query
 * keyed on a written param (see {@link useLocationSearchParams}) loads as part of it: until it lands the
 * values already show the new URL and later writes build on it.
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
 * The params as a store the page owns, for a page whose own state is what its URL records (an editor
 * shared by link). Seeded from the URL, then the store is the source of truth: the setter changes it
 * in its draft and mirrors it to the URL, never reading the URL back. No
 * query belongs keyed on such a definition.
 *
 * URL writes are throttled (the first one right away, those following it at most every
 * {@link STORE_URL_WRITE_INTERVAL_MS}) and encode the store as it is when they run. One still waiting
 * is written before the page navigates away. A navigation that brings other values than the store
 * last wrote (a link to the page with another state) seeds the store again.
 */
export function useSearchParamsStore<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): [Store<SearchParamsValues<Shape>>, SetSearchParamsStore<Shape>] {
	const location = useLocation();
	const setSearchParams = useSetSearchParams(definition);
	const relevantSearch = createMemo(() =>
		SearchParams.pickRelevantSearch(definition.keys, location.search),
	);
	// the store's own writes still to show up in the location, oldest first
	const ownWrites: string[] = [];
	let pendingWrite: ReturnType<typeof setTimeout> | undefined;
	let lastWriteAt = Number.NEGATIVE_INFINITY;

	const [values, setValues] = createStore<SearchParamsValues<Shape>>(
		(draft) => {
			const search = relevantSearch();
			const ownWriteIndex = ownWrites.indexOf(search);
			if (ownWriteIndex !== -1) {
				ownWrites.splice(0, ownWriteIndex + 1);
				return;
			}

			ownWrites.length = 0;
			cancelPendingWrite();
			Object.assign(draft, definition.parse(new URLSearchParams(search)));
		},
		// filled by the first run; `never` as the seed type can't be checked against a generic shape
		{} as never,
	);

	const writeUrl = () => {
		pendingWrite = undefined;
		lastWriteAt = performance.now();

		const written = setSearchParams(snapshot(values));
		if (written !== undefined) {
			ownWrites.push(SearchParams.pickRelevantSearch(definition.keys, written));
		}
	};

	const scheduleUrlWrite = () => {
		if (pendingWrite !== undefined) return;

		pendingWrite = setTimeout(
			writeUrl,
			Math.max(
				0,
				lastWriteAt + STORE_URL_WRITE_INTERVAL_MS - performance.now(),
			),
		);
	};

	function cancelPendingWrite() {
		clearTimeout(pendingWrite);
		pendingWrite = undefined;
	}

	// leaving, the router is done with this page: written straight to the history entry
	const writePendingUrlOnLeave = () => {
		if (pendingWrite === undefined) return;
		cancelPendingWrite();

		const next = SearchParams.applyToSearchParams(
			definition,
			new URLSearchParams(window.location.search),
			snapshot(values),
		);
		const search = next.toString();
		window.history.replaceState(
			window.history.state,
			"",
			`${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`,
		);
	};

	if (!isServer) {
		useBeforeLeave((event) => {
			// back and forward have already moved to another history entry
			const isStillOnLeavingEntry =
				window.location.pathname === event.from.pathname &&
				window.location.search === event.from.search;
			if (isStillOnLeavingEntry) writePendingUrlOnLeave();
		});
	}

	onSettled(() => {
		window.addEventListener("pagehide", writePendingUrlOnLeave);

		return () => {
			window.removeEventListener("pagehide", writePendingUrlOnLeave);
			cancelPendingWrite();
		};
	});

	const set: SetSearchParamsStore<Shape> = (update, opts) => {
		setValues(update);
		if (opts?.writeUrl !== false) scheduleUrlWrite();
	};

	return [values, set];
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

/** The returned setter gives the search it navigated to, `undefined` when the write changed nothing. */
function useSetSearchParams<Shape extends AnyShape>(
	definition: SearchParamsDefinition<Shape>,
): (
	updates: Partial<SearchParamsValues<Shape>>,
	opts?: SetSearchParamsOptions,
) => string | undefined {
	const navigate = useNavigate() as unknown as ComposingNavigator;
	const location = useLocation();
	const isRouting = isServer ? () => false : useIsRouting();

	const write: ReturnType<typeof useSetSearchParams<Shape>> = (
		updates,
		opts,
	) => {
		const written = (search: string) => {
			const current = new URLSearchParams(search);
			const queryString = SearchParams.applyToSearchParams(
				definition,
				current,
				updates,
			).toString();

			return {
				search: queryString ? `?${queryString}` : "",
				isChange: queryString !== current.toString(),
			};
		};

		const { pathname, hash } = window.location;
		const hasPendingNavigation = isRouting();
		if (!hasPendingNavigation && !written(window.location.search).isChange) {
			return;
		}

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
				replace: opts?.replace ?? true,
				scroll: !(opts?.preventScrollReset ?? true),
			},
		);
		if (searchAfterWrite !== undefined) {
			setWriteInFlight({ pathname, search: searchAfterWrite });
		}

		return searchAfterWrite;
	};

	// reads where the router is at the time of the write, also for one made in an effect
	return (updates, opts) => untrack(() => write(updates, opts));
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
