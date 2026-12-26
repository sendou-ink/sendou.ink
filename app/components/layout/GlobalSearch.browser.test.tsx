import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "~/utils/test-render";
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

		await render(() => <GlobalSearch />, { history: "browser" });
		await expect.element(page.getByRole("dialog")).toBeVisible();

		window.history.back();

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
	});

	test("the header button opens and closes the search keeping the page's search params", async () => {
		const url = new URL(window.location.href);
		url.searchParams.set("mode", "SZ");
		window.history.replaceState(null, "", url);

		await render(() => <GlobalSearch />, { history: "browser" });
		await page.getByRole("link", { name: /search/i }).click();
		await expect.element(page.getByRole("dialog")).toBeVisible();
		expect(currentSearchParams().get("mode")).toBe("SZ");

		await userEvent.keyboard("{Escape}");

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		expect(currentSearchParams().get("mode")).toBe("SZ");
	});

	test("leaves the page's own weapon and type params alone", async () => {
		const url = new URL(window.location.href);
		url.searchParams.set("weapon", "1000");
		url.searchParams.set("type", "teams");
		window.history.replaceState(null, "", url);

		await render(() => <GlobalSearch />, { history: "browser" });
		await page.getByRole("link", { name: /search/i }).click();
		await expect.element(page.getByRole("searchbox")).toHaveValue("");

		await userEvent.keyboard("{Escape}");

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		expect(currentSearchParams().get("weapon")).toBe("1000");
		expect(currentSearchParams().get("type")).toBe("teams");
	});

	test("the close button closes the search on a phone", async () => {
		await page.viewport(375, 812);
		pushSearchParamOpen();

		await render(() => <GlobalSearch />, { history: "browser" });
		await page.getByRole("button", { name: "Close" }).click();

		await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
		expect(currentSearchParams().get("search")).toBeNull();
	});

	test("picking a weapon with a tap keeps the focus, and a phone's keyboard, in the search field", async () => {
		pushSearchParamOpen();

		await render(() => <GlobalSearch />, { history: "browser" });
		await userEvent.type(page.getByRole("searchbox"), "w.splattershot");
		await page
			.getByRole("option", { name: "Splattershot", exact: true })
			.click();

		await expect
			.element(page.getByRole("option", { name: "Builds", exact: true }))
			.toBeVisible();
		await expect.element(page.getByRole("searchbox")).toHaveFocus();
	});

	test("picking a weapon with the keyboard focuses its first page", async () => {
		pushSearchParamOpen();

		await render(() => <GlobalSearch />, { history: "browser" });
		await userEvent.type(page.getByRole("searchbox"), "w.splattershot");
		await userEvent.keyboard("{ArrowDown}{Enter}");

		await expect
			.element(page.getByRole("option", { name: "Builds", exact: true }))
			.toHaveFocus();
	});

	test("typing in a weapon's menu searches again", async () => {
		pushSearchParamOpen();

		await render(() => <GlobalSearch />, { history: "browser" });
		await userEvent.type(page.getByRole("searchbox"), "w.splattershot");
		await page
			.getByRole("option", { name: "Splattershot", exact: true })
			.click();
		await userEvent.type(page.getByRole("searchbox"), "dualie");

		await expect
			.element(
				page.getByRole("option", { name: "Dapple Dualies", exact: true }),
			)
			.toBeVisible();
	});
});
