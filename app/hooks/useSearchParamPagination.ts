import { type Accessor, createEffect } from "solid-js";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import type {
	ParamDef,
	SearchParamsDefinition,
	SearchParamsValues,
} from "~/modules/search-params/search-params";

type AnyShape = Record<string, ParamDef<any>>;

type PageParamKey<Shape extends AnyShape> = {
	[K in keyof Shape]: Shape[K] extends ParamDef<number> ? K : never;
}[keyof Shape] &
	string;

/**
 * `<Pagination />` props for pages whose current page lives in the definition's `page` search param (or
 * `param` when given) and whose loader slices the results. For a list fully on the client see `usePagination`.
 * `currentPage` and `pagesCount` are accessors (taken and returned).
 *
 * Changing the page scrolls to the top of the page, or to `scrollTarget()` once the new page has rendered.
 */
export function useSearchParamPagination<Shape extends AnyShape>(options: {
	definition: SearchParamsDefinition<Shape>;
	/** The search param holding the page, for a page with more than one paginated list. */
	param?: PageParamKey<Shape>;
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
		const param = options.param ?? ("page" as PageParamKey<Shape>);
		setParams({ [param]: page } as Partial<SearchParamsValues<Shape>>, {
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
