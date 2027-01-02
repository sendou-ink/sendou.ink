import type { Page } from "@playwright/test";

/** The site layout header's Menu (every page, in groups) and the quick access icons next to it. */
export class TopNavMenus {
	private readonly page: Page;
	readonly locators;

	constructor(page: Page) {
		this.page = page;
		const nav = page.getByTestId("top-nav");
		this.locators = {
			menuButton: nav.getByRole("button", { name: "Menu", exact: true }),
			// a closed menu stays rendered as the hover preview, so anything
			// asserted about an open menu has to be scoped to it
			openMenu: page.locator(":popover-open > [class*='menuContent']"),
			quickAccess: nav.getByTestId("top-nav-quick-access"),
		};
	}

	async open() {
		await this.locators.menuButton.click();
	}

	async close() {
		await this.page.keyboard.press("Escape");
	}

	link(name: string) {
		return this.locators.openMenu.getByRole("link", { name, exact: true });
	}

	/** Names of the quick access icons in order, those cut off for lack of room included. */
	quickAccessNames() {
		return this.locators.quickAccess
			.locator("a")
			.evaluateAll((links) => links.map((link) => link.getAttribute("title")));
	}

	quickAccessLink(name: string) {
		return this.locators.quickAccess.getByRole("link", { name, exact: true });
	}
}
