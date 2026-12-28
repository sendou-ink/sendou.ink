import { redirect } from "./http";

/**
 * Pagination state for a query. `pagesCount` is at least 1; a `page` past it throws a redirect to the
 * `pageHref` of the last page.
 */
export function paginate({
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

/** {@link paginate} for a list the query already holds whole: also returns the current page's slice of `items`. */
export function paginateItems<T>({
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
	const pagination = paginate({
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
