import type { ResponseEnvelope } from "@solidjs/web";
import { describe, expect, test } from "vitest";
import { redirect } from "./http";
import {
	errorToast,
	errorToastIfFalsy,
	errorToastMessageOf,
	paginate,
	paginateItems,
	safeReturnTo,
	successToast,
	successToastWithRedirect,
} from "./remix.server";
import { flashToastFromCookies, type ToastAnswer } from "./server-toast";

const buildUrl = (url: string) => new URL(url);

const captureRedirect = (fn: () => void) => {
	try {
		fn();
	} catch (thrown) {
		if (thrown instanceof Response) return thrown;
		throw thrown;
	}
	return null;
};

const redirectLocation = (fn: () => void) =>
	captureRedirect(fn)!.headers.get("Location")!;

describe("paginateItems()", () => {
	test.each([
		{ why: "first page", page: 1, expected: [1, 2] },
		{ why: "middle page", page: 2, expected: [3, 4] },
		{ why: "partial last page", page: 3, expected: [5] },
	])("slices the $why", ({ page, expected }) => {
		const result = paginateItems({
			url: buildUrl(`https://sendou.ink/xsearch?page=${page}`),
			page,
			pageSize: 2,
			items: [1, 2, 3, 4, 5],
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
				paginateItems({
					url: buildUrl("https://sendou.ink/xsearch?page=9"),
					page: 9,
					pageSize: 2,
					items: [1, 2, 3],
				}),
			),
		).toBe("/xsearch?page=2");
	});
});

describe("paginate()", () => {
	test("returns the page count rounded up", () => {
		const result = paginate({
			url: buildUrl("https://sendou.ink/vods?page=1"),
			page: 1,
			pageSize: 10,
			totalCount: 41,
		});

		expect(result).toEqual({ currentPage: 1, pagesCount: 5 });
	});

	test("does not redirect when page is within bounds", () => {
		const response = captureRedirect(() =>
			paginate({
				url: buildUrl("https://sendou.ink/vods?page=2"),
				page: 2,
				pageSize: 10,
				totalCount: 50,
			}),
		);

		expect(response).toBeNull();
	});

	test("does not redirect when page equals pagesCount", () => {
		const response = captureRedirect(() =>
			paginate({
				url: buildUrl("https://sendou.ink/vods?page=5"),
				page: 5,
				pageSize: 10,
				totalCount: 50,
			}),
		);

		expect(response).toBeNull();
	});

	test("redirects to last page when page exceeds pagesCount", () => {
		const response = captureRedirect(() =>
			paginate({
				url: buildUrl("https://sendou.ink/vods?page=99"),
				page: 99,
				pageSize: 10,
				totalCount: 50,
			}),
		);

		expect(response).not.toBeNull();
		expect(response?.headers.get("Location")).toBe("/vods?page=5");
	});

	test("preserves other search params when redirecting", () => {
		const response = captureRedirect(() =>
			paginate({
				url: buildUrl(
					"https://sendou.ink/vods?type=TOURNAMENT&page=99&mode=SZ",
				),
				page: 99,
				pageSize: 10,
				totalCount: 25,
			}),
		);

		const location = response?.headers.get("Location");
		expect(location).not.toBeNull();
		const locationUrl = new URL(location!, "https://sendou.ink");
		expect(locationUrl.pathname).toBe("/vods");
		// biome-ignore-start lint/plugin: asserting on the raw redirect URL is the point of the test
		expect(locationUrl.searchParams.get("page")).toBe("3");
		expect(locationUrl.searchParams.get("type")).toBe("TOURNAMENT");
		expect(locationUrl.searchParams.get("mode")).toBe("SZ");
		// biome-ignore-end lint/plugin: asserting on the raw redirect URL is the point of the test
	});

	test("stays on page 1 when there are no results", () => {
		const result = paginate({
			url: buildUrl("https://sendou.ink/vods?page=1"),
			page: 1,
			pageSize: 10,
			totalCount: 0,
		});

		expect(result).toEqual({ currentPage: 1, pagesCount: 1 });
	});

	test("redirects to page 1 when there are no results and page exceeds 1", () => {
		const response = captureRedirect(() =>
			paginate({
				url: buildUrl("https://sendou.ink/vods?page=4"),
				page: 4,
				pageSize: 10,
				totalCount: 0,
			}),
		);

		expect(response?.headers.get("Location")).toBe("/vods?page=1");
	});
});

describe("safeReturnTo()", () => {
	test.each([
		["/u/sendou", "a same-site path"],
		["/calendar?page=2", "a path with search params"],
		["/", "the root path"],
	])("returns %s (%s)", (value) => {
		expect(safeReturnTo(value)).toBe(value);
	});

	test.each([
		["//evil.com", "protocol-relative URL"],
		["/\\evil.com", "backslash the browser normalises to a slash"],
		["/\\\\evil.com", "double backslash"],
		["https://evil.com", "absolute URL"],
		["evil.com", "no leading slash"],
		["\\/evil.com", "leading backslash"],
		["/\t/evil.com", "tab the browser drops"],
		["/\n/evil.com", "line break the browser drops"],
		["/u/名前", "non-ASCII character"],
	])("returns null for %s (%s)", (value) => {
		expect(safeReturnTo(value)).toBeNull();
	});

	test("returns null for a non-string value", () => {
		expect(safeReturnTo(null)).toBeNull();
	});
});

describe("successToastWithRedirect()", () => {
	const redirectWith = (headers?: HeadersInit) =>
		captureRedirect(() =>
			successToastWithRedirect({
				message: "Logged in",
				url: "/to/1/brackets?bracket=1#top",
				headers,
			}),
		);

	test("redirects to the url as it is, the toast in a cookie", () => {
		const response = redirectWith()!;

		expect(response.headers.get("Location")).toBe(
			"/to/1/brackets?bracket=1#top",
		);
		expect(flashToastFromCookies(response.headers.get("Set-Cookie")!)).toEqual({
			message: "Logged in",
			variant: "success",
		});
	});

	test("keeps the cookies already set", () => {
		const response = redirectWith([["Set-Cookie", "session=1"]])!;

		expect(response.headers.getSetCookie()).toEqual([
			"session=1",
			expect.stringContaining("Logged%20in"),
		]);
	});
});

describe("errorToast()", () => {
	test("throws the toast as the answer, refreshing nothing", () => {
		const thrown = captureRedirect(() => errorToast("No"))!;

		expect(errorToastMessageOf(thrown)).toBe("No");
		expect(thrown.headers.get("Location")).toBeNull();
		expect(thrown.headers.get("X-Revalidate")).toBe(",");
	});

	test("refreshes the queries named", () => {
		const thrown = captureRedirect(() =>
			errorToastIfFalsy(false, "Post not found", { revalidate: ["posts"] }),
		)!;

		expect(thrown.headers.get("X-Revalidate")).toBe("posts");
	});
});

describe("errorToastMessageOf()", () => {
	test.each([
		{
			why: "a success toast",
			value: successToast("Saved", { revalidate: [] }),
		},
		{ why: "a redirect", value: redirect("/") },
		{ why: "an error", value: new Error("No") },
		{ why: "nothing", value: undefined },
	])("is null for $why", ({ value }) => {
		expect(errorToastMessageOf(value)).toBeNull();
	});
});

describe("successToast()", () => {
	test("redirects along with the toast", () => {
		const answer = successToast("Tournament finalized", {
			revalidate: "*",
			redirectTo: "/to/1/results",
		}) as unknown as ResponseEnvelope<ToastAnswer>;

		expect(answer.value).toEqual({
			toast: { message: "Tournament finalized", variant: "success" },
		});
		expect(answer.status).toBe(302);
		expect(answer.headers.get("Location")).toBe("/to/1/results");
	});
});
