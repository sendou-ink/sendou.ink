// twin-of: TopNavMenus.browser.test.tsx@8a8f38a5279a
// twin-of: TopNavMenus.browser.test.tsx@0
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "~/utils/test-render.solid";
import { TopNavMenus } from "./TopNavMenus";

const viewportBefore = { width: window.innerWidth, height: window.innerHeight };

// the top nav is the desktop navigation, shown from the tablet breakpoint up
beforeEach(async () => {
	await page.viewport(1280, 720);
});

afterEach(async () => {
	await page.viewport(viewportBefore.width, viewportBefore.height);
});

function openPopovers() {
	return [...document.querySelectorAll<HTMLElement>("[popover]:popover-open")];
}

describe("TopNavMenus", () => {
	test("hovering another item while a menu is open moves the open menu there", async () => {
		const screen = await render(() => <TopNavMenus />);

		await screen.getByRole("button", { name: "Play" }).click();
		await vi.waitFor(() => {
			expect(openPopovers()).toHaveLength(1);
			expect(openPopovers()[0].querySelector('a[href="/q"]')).not.toBeNull();
		});

		await userEvent.hover(screen.getByRole("button", { name: "Tools" }));

		await vi.waitFor(() => {
			const open = openPopovers();
			expect(open).toHaveLength(1);
			expect(open[0].querySelector('a[href="/analyzer"]')).not.toBeNull();
		});
	});

	test("hovering an item with no menu open leaves every menu closed", async () => {
		const screen = await render(() => <TopNavMenus />);

		await userEvent.hover(screen.getByRole("button", { name: "Tools" }));
		await new Promise((resolve) => setTimeout(resolve, 100));

		expect(openPopovers()).toHaveLength(0);
	});
});
