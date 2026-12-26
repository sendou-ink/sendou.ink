import { redirect } from "./http";

/**
 * Pagination state for a query driven by the `page` search param (or `param` when given). `pagesCount`
 * is at least 1; a `page` past it throws a redirect to the last page (other search params preserved).
 */
export function paginate({
	url,
	page,
	pageSize,
	totalCount,
	param = "page",
}: {
	url: URL;
	page: number;
	pageSize: number;
	totalCount: number;
	/** The search param holding the page, for a page with more than one paginated list. */
	param?: string;
}): { currentPage: number; pagesCount: number } {
	return paginateQuery({
		page,
		pageSize,
		totalCount,
		pageHref: (lastPage) => {
			const searchParams = new URLSearchParams(url.searchParams);
			searchParams.set(param, String(lastPage));

			return `${url.pathname}?${searchParams.toString()}`;
		},
	});
}

/** {@link paginate} for a query, which has no URL of its own: `pageHref` gives the one of the last page. */
export function paginateQuery({
	page,
	pageSize,
	totalCount,
	pageHref,
}: {
	page: number;
	pageSize: number;
	totalCount: number;
	pageHref: (page: number) => string;
}): { currentPage: number; pagesCount: number } {
	const pagesCount = Math.max(1, Math.ceil(totalCount / pageSize));

	if (page > pagesCount) throw redirect(pageHref(pagesCount));

	return { currentPage: page, pagesCount };
}

/** `paginate` for a list the query already holds whole: also returns the current page's slice of `items`. */
export function paginateItems<T>({
	url,
	page,
	pageSize,
	items,
}: {
	url: URL;
	page: number;
	pageSize: number;
	items: T[];
}): { items: T[]; currentPage: number; pagesCount: number } {
	const pagination = paginate({
		url,
		page,
		pageSize,
		totalCount: items.length,
	});

	return {
		items: items.slice(
			(pagination.currentPage - 1) * pageSize,
			pagination.currentPage * pageSize,
		),
		...pagination,
	};
}

/** {@link paginateItems} for a query, which has no URL of its own: `pageHref` gives the one of the last page. */
export function paginateQueryItems<T>({
	page,
	pageSize,
	items,
	pageHref,
}: {
	page: number;
	pageSize: number;
	items: T[];
	pageHref: (page: number) => string;
}): { items: T[]; currentPage: number; pagesCount: number } {
	const pagination = paginateQuery({
		page,
		pageSize,
		totalCount: items.length,
		pageHref,
	});

	return {
		items: items.slice((page - 1) * pageSize, page * pageSize),
		...pagination,
	};
}
