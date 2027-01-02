import type { Page } from "@playwright/test";
import {
	expect,
	expectIsHydrated,
	impersonate,
	test,
} from "./helpers/playwright";
import { FrontPage } from "./pages/front-page/front-page";
import { GlobalSearchDialog } from "./pages/search/global-search-dialog";

const POLYFILL_URL = /\/assets\/temporal-polyfill-/;

test.describe("Temporal polyfill", () => {
	test("loads before the page's own scripts in a browser without Temporal", async ({
		page,
	}) => {
		await page.addInitScript(() => {
			Reflect.deleteProperty(globalThis, "Temporal");
			// the parser is done with the head once it gets to the body
			new MutationObserver((_, observer) => {
				if (!document.body) return;
				document.documentElement.dataset.temporalInBody = String(
					"Temporal" in globalThis,
				);
				observer.disconnect();
			}).observe(document, { childList: true, subtree: true });
		});
		const polyfillRequests = trackPolyfillRequests(page);
		await impersonate(page);

		await new FrontPage(page).gotoWithoutHydrating();
		await expectIsHydrated(page);

		expect(polyfillRequests).toHaveLength(1);
		expect(
			await page.evaluate(() => ({
				inBody: document.documentElement.dataset.temporalInBody,
				epoch: Temporal.Instant.from("1970-01-01T00:00:01Z").epochMilliseconds,
				scriptsLeft: document.querySelectorAll(
					'script[src*="temporal-polyfill"]',
				).length,
			})),
		).toEqual({ inBody: "true", epoch: 1000, scriptsLeft: 0 });

		await new GlobalSearchDialog(page).open();
	});

	test("is not requested by a browser with Temporal", async ({ page }) => {
		const polyfillRequests = trackPolyfillRequests(page);

		await new FrontPage(page).gotoWithoutHydrating();
		await expectIsHydrated(page);

		expect(polyfillRequests).toEqual([]);
	});
});

function trackPolyfillRequests(page: Page) {
	const urls: string[] = [];
	page.on("request", (request) => {
		if (POLYFILL_URL.test(request.url())) urls.push(request.url());
	});

	return urls;
}
