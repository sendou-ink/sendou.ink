import { createBrowserRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { GlobalSearch } from "./GlobalSearch";

let hrefBefore = window.location.href;

beforeEach(() => {
	hrefBefore = window.location.href;
});

afterEach(() => {
	window.history.replaceState(null, "", hrefBefore);
});

function pushSearchParamOpen() {
	const url = new URL(window.location.href);
	url.searchParams.set("search", "open");
	window.history.pushState(null, "", url);
}

function currentSearchParams() {
	return new URLSearchParams(window.location.search);
}

describe("GlobalSearch", () => {
	test("opens from the search param and closes when navigating back pops it", async () => {
		pushSearchParamOpen();

		const router = createBrowserRouter([
			{ path: "*", element: <GlobalSearch /> },
		]);
		await render(<RouterProvider router={router} />);
		await expect.element(page.getByRole("dialog")).toBeVisible();

		window.history.back();

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
	});

	test("the header button opens and closes the search keeping the page's search params", async () => {
		const url = new URL(window.location.href);
		url.searchParams.set("mode", "SZ");
		window.history.replaceState(null, "", url);

		const router = createBrowserRouter([
			{ path: "*", element: <GlobalSearch /> },
		]);
		await render(<RouterProvider router={router} />);
		await page.getByRole("link", { name: /search/i }).click();
		await expect.element(page.getByRole("dialog")).toBeVisible();
		expect(currentSearchParams().get("mode")).toBe("SZ");

		await userEvent.keyboard("{Escape}");

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		expect(currentSearchParams().get("mode")).toBe("SZ");
	});
});
