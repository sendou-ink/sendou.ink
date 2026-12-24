import { type Accessor, createMemo, createSignal } from "solid-js";
import { SEARCH_DEBOUNCE_MS } from "~/features/search/search-constants";
import { useDebounce } from "~/hooks/useDebounce";
import { logger } from "~/utils/logger";

/** Sentinel items rendered in place of real results while loading, when empty or when the search failed. */
type EntitySearchPlaceholder =
	| { id: "PLACEHOLDER" }
	| { id: "NO_RESULTS" }
	| { id: "UNAVAILABLE" };

type EntitySearchItem<TItem> = TItem | EntitySearchPlaceholder;

interface UseEntitySearchArgs<TItem extends { id: number }, TData> {
	/** Searches (debounced) as the user types, e.g. with a search query. */
	load: (query: string) => Promise<TData>;
	/** Return `null` when the data does not (yet) correspond to the query (`undefined` before the first load or after a failed one), showing a placeholder, or `"UNAVAILABLE"` when the search failed. */
	parseResults: (
		data: TData | undefined,
		query: string,
	) => TItem[] | null | "UNAVAILABLE";
	/** renders the selection before it is picked from the results (e.g. when editing) */
	initialItem?: Accessor<TItem | undefined>;
	/** preselected on mount even before its item is resolved */
	initialSelectedId?: Accessor<number | undefined>;
	onChange?: (item: TItem | null) => void;
}

/** `filterText`, `items` and `selectedKey` are accessors. */
export interface EntitySearch<TItem extends { id: number }> {
	filterText: Accessor<string>;
	setFilterText: (text: string) => void;
	items: Accessor<EntitySearchItem<TItem>[]>;
	selectedKey: Accessor<number | null>;
	onSelectionChange: (key: number) => void;
	onOpenChange: (isOpen: boolean) => void;
}

/** State + data fetching for the entity search selects (`UserSearch` etc.); pass the result as `SearchSelect`'s `search` prop. */
export function useEntitySearch<TItem extends { id: number }, TData>(
	args: UseEntitySearchArgs<TItem, TData>,
): EntitySearch<TItem> {
	const [filterText, setFilterText] = createSignal("");
	// a memo, so that the initial item refetched with the same id keeps the user's pick
	const initialSelectedId = createMemo(() => args.initialSelectedId?.());
	// a new preselected id selects it, its removal keeps the current selection
	const [selectedKey, setSelectedKey] = createSignal<number | null>((prev) => {
		const id = initialSelectedId();
		return typeof id === "number" ? id : (prev ?? null);
	});
	const [pickedItem, setPickedItem] = createSignal<TItem | null>(null);
	const [isOpen, setIsOpen] = createSignal(false);

	const [queryData, setQueryData] = createSignal<TData | undefined>(undefined);

	const query = createMemo(() => filterText().trim());

	useDebounce(
		() => {
			const currentQuery = query();
			if (!currentQuery) return;
			void args.load(currentQuery).then(
				(data) => setQueryData(() => data),
				(error) => logger.warn("Search failed", error),
			);
		},
		SEARCH_DEBOUNCE_MS,
		query,
	);

	// loads are not aborted when the query changes, so a slower stale response is ignored
	const latestMatchingData = createMemo<TData | undefined>((prev) => {
		const data = queryData();
		return args.parseResults(data, query()) === null ? prev : data;
	});

	const selectedItem = createMemo(() =>
		[pickedItem(), args.initialItem?.()].find(
			(item) => item && item.id === selectedKey(),
		),
	);

	// the closed select renders the selection from its item, the open list shows only results
	const items = createMemo<EntitySearchItem<TItem>[]>(() => {
		const selected = selectedItem();
		return !isOpen() && selected
			? [selected]
			: toEntitySearchItems(args.parseResults(latestMatchingData(), query()));
	});

	const onSelectionChange = (key: number) => {
		const item = items().find(
			(candidate): candidate is TItem => candidate.id === key,
		);
		setSelectedKey(key);
		if (item) {
			setPickedItem(() => item);
			args.onChange?.(item);
		}
	};

	return {
		filterText,
		setFilterText,
		items,
		selectedKey,
		onSelectionChange,
		onOpenChange: setIsOpen,
	};
}

function toEntitySearchItems<TItem extends { id: number }>(
	parsed: TItem[] | null | "UNAVAILABLE",
): EntitySearchItem<TItem>[] {
	if (parsed === null) return [{ id: "PLACEHOLDER" }];
	if (parsed === "UNAVAILABLE") return [{ id: "UNAVAILABLE" }];
	if (parsed.length === 0) return [{ id: "NO_RESULTS" }];
	return parsed;
}
