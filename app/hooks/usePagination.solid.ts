// twin-of: usePagination.ts@d787ef793823
import { type Accessor, createMemo, createSignal } from "solid-js";

/**
 * Pages through a list held fully on the client. `items` and `pageSize` are accessors;
 * `pagesCount`, `currentPage`, `itemsToDisplay` and `everythingVisible` are returned as accessors.
 */
export function usePagination<T>(options: {
	items: Accessor<T[]>;
	pageSize: Accessor<number>;
	initialPage?: number;
	scrollToTop?: boolean;
}) {
	const scrollToTop = options.scrollToTop ?? true;
	const pagesCount = createMemo(() =>
		Math.ceil(options.items().length / options.pageSize()),
	);

	// an external list change can leave us on a page that no longer exists
	const [currentPage, setCurrentPage] = createSignal<number>((previous) => {
		const page = previous ?? options.initialPage ?? 1;
		return page > 1 && page > pagesCount() ? 1 : page;
	});

	const itemsToDisplay = createMemo(() => {
		const pageSize = options.pageSize();
		return options
			.items()
			.slice((currentPage() - 1) * pageSize, currentPage() * pageSize);
	});

	const nextPage = () => {
		if (currentPage() < pagesCount()) {
			setCurrentPage((prev) => prev + 1);
			if (scrollToTop) window.scrollTo(0, 0);
		}
	};

	const previousPage = () => {
		if (currentPage() > 1) {
			setCurrentPage((prev) => prev - 1);
			if (scrollToTop) window.scrollTo(0, 0);
		}
	};

	const setPage = (page: number) => {
		if (page > 0 && page <= pagesCount()) {
			setCurrentPage(page);
			if (scrollToTop) window.scrollTo(0, 0);
		}
	};

	return {
		pagesCount,
		currentPage,
		itemsToDisplay,
		nextPage,
		previousPage,
		setPage,
		everythingVisible: () => options.items().length === itemsToDisplay().length,
	};
}
