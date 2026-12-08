// twin-of: useSearchParamPagination.ts@293f260b7f80
import { type Accessor, createEffect } from "solid-js";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "~/modules/search-params/search-params";

type PaginatedShape = { page: ParamDef<number> } & Record<
	string,
	ParamDef<any>
>;

/**
 * `<Pagination />` props for pages whose current page lives in the definition's `page` search param and
 * whose loader slices the results. For a list fully on the client see `usePagination`.
 * `currentPage` and `pagesCount` are accessors (taken and returned).
 *
 * Changing the page scrolls to the top of the page, or to `scrollTarget()` once the new page has rendered.
 */
export function useSearchParamPagination<
	Shape extends PaginatedShape,
>(options: {
	definition: SearchParamsDefinition<Shape>;
	currentPage: Accessor<number>;
	pagesCount: Accessor<number>;
	scrollTarget?: () => HTMLElement | undefined;
}) {
	const [, setParams] = useSearchParamsTyped(options.definition);
	let scrollPending = false;

	createEffect(options.currentPage, () => {
		if (!scrollPending) return;
		scrollPending = false;
		options.scrollTarget?.()?.scrollIntoView({ block: "start" });
	});

	const setPage = (page: number) => {
		scrollPending = Boolean(options.scrollTarget);
		setParams({ page } as Partial<SearchParamsValues<Shape>>, {
			replace: false,
			preventScrollReset: Boolean(options.scrollTarget),
		});
	};

	return {
		currentPage: options.currentPage,
		pagesCount: options.pagesCount,
		setPage,
		nextPage: () => setPage(options.currentPage() + 1),
		previousPage: () => setPage(options.currentPage() - 1),
	};
}
