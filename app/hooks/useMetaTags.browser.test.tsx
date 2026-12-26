import { createMemo } from "solid-js";
import { describe, expect, test } from "vitest";
import { renderByNavigation } from "~/utils/test-render";
import { useMetaTags } from "./useMetaTags";

function Layout() {
	useMetaTags(() => ({ title: "Badges" }));

	return <Badge />;
}

function Badge() {
	const name = createMemo(async () => {
		await new Promise((resolve) => setTimeout(resolve, 20));
		return "4v4 Sundaes";
	});
	useMetaTags(() => ({ title: name() }));

	return <h1>{name()}</h1>;
}

describe("useMetaTags", () => {
	test("keeps a nested page's title over its layout's when both are reached by a link", async () => {
		const screen = await renderByNavigation(() => <Layout />);

		await expect.element(screen.getByText("4v4 Sundaes")).toBeVisible();
		await expect.poll(() => document.title).toBe("4v4 Sundaes | sendou.ink");
	});
});
