import type { Page } from "@playwright/test";
import {
	expectIsHydrated,
	holdScripts,
	impersonate,
	test,
} from "./helpers/playwright";
import { FrontPage } from "./pages/front-page/front-page";
import { GlobalSearchDialog } from "./pages/search/global-search-dialog";

interface AddedElements {
	tagNames: string[];
	position: "prepend" | "after";
	/** Selector of the element they are added to the start of or after. */
	target: string;
}

test.describe("Elements added by ads and browser extensions", () => {
	const CASES: Array<{ where: string; added: AddedElements }> = [
		{
			where: "a consent banner at the start of the body",
			added: { tagNames: ["div"], position: "prepend", target: "body" },
		},
		{
			where: "a style at the start of the head",
			added: { tagNames: ["style"], position: "prepend", target: "head" },
		},
		{
			where: "many styles at the start of the head",
			added: {
				tagNames: Array(8).fill("style"),
				position: "prepend",
				target: "head",
			},
		},
		{
			where: "a style between the page's own tags in the head",
			added: {
				tagNames: ["style"],
				position: "after",
				target: "meta[charset]",
			},
		},
	];

	for (const { where, added } of CASES) {
		test(`the page works with ${where}`, async ({ page }) => {
			await impersonate(page);

			const releaseScripts = await holdScripts(page);
			await new FrontPage(page).gotoWithoutHydrating();
			await addElements(page, added);
			releaseScripts();
			await expectIsHydrated(page);

			await new GlobalSearchDialog(page).open();
		});
	}
});

/** Throws when the target is not on the page. */
function addElements(page: Page, added: AddedElements) {
	return page.evaluate(({ tagNames, position, target }) => {
		const element = document.querySelector(target);
		if (!element) throw new Error(`No ${target} on the page`);

		element[position](
			...tagNames.map((tagName) => document.createElement(tagName)),
		);
	}, added);
}
