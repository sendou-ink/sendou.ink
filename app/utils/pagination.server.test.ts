import { describe, expect, test } from "vitest";
import { paginate, paginateItems } from "./pagination.server";

const pageHref = (page: number) => `/vods?type=TOURNAMENT&page=${page}`;

const redirectLocation = (fn: () => void) => {
	try {
		fn();
	} catch (thrown) {
		if (thrown instanceof Response) return thrown.headers.get("Location");
		throw thrown;
	}
	return null;
};

describe("paginateItems()", () => {
	test.each([
		{ why: "first page", page: 1, expected: [1, 2] },
		{ why: "middle page", page: 2, expected: [3, 4] },
		{ why: "partial last page", page: 3, expected: [5] },
	])("slices the $why", ({ page, expected }) => {
		const result = paginateItems({
			page,
			pageSize: 2,
			items: [1, 2, 3, 4, 5],
			pageHref,
		});

		expect(result).toEqual({
			items: expected,
			currentPage: page,
			pagesCount: 3,
		});
	});

	test("redirects to the last page when page exceeds pagesCount", () => {
		expect(
			redirectLocation(() =>
				paginateItems({ page: 9, pageSize: 2, items: [1, 2, 3], pageHref }),
			),
		).toBe(pageHref(2));
	});
});

describe("paginate()", () => {
	test.each([
		{ why: "rounds the page count up", page: 1, totalCount: 41, pagesCount: 5 },
		{ why: "allows the last page", page: 5, totalCount: 50, pagesCount: 5 },
		{
			why: "has one page when there are no results",
			page: 1,
			totalCount: 0,
			pagesCount: 1,
		},
	])("$why", ({ page, totalCount, pagesCount }) => {
		expect(paginate({ page, pageSize: 10, totalCount, pageHref })).toEqual({
			currentPage: page,
			pagesCount,
		});
	});

	test.each([
		{ why: "the last page", page: 99, totalCount: 50, lastPage: 5 },
		{
			why: "page 1 when there are no results",
			page: 4,
			totalCount: 0,
			lastPage: 1,
		},
	])(
		"redirects a page past the end to $why",
		({ page, totalCount, lastPage }) => {
			expect(
				redirectLocation(() =>
					paginate({ page, pageSize: 10, totalCount, pageHref }),
				),
			).toBe(pageHref(lastPage));
		},
	);
});
