import type { Page, Request } from "@playwright/test";
import { expect } from "./playwright";

/**
 * Holds back the page's requests `matches` picks until released, for forcing the order responses
 * land in. Only for a page-scoped race test: any route turns the browser's HTTP cache off.
 */
export async function holdRequests(
	page: Page,
	matches: (request: Request, url: URL) => boolean,
) {
	const waiting: Array<() => void> = [];
	let holding = true;
	let heldCount = 0;

	await page.route(
		(url) => url.pathname.endsWith(".data") || url.pathname === "/__manifest",
		async (route) => {
			const request = route.request();
			if (!holding || !matches(request, new URL(request.url()))) {
				return route.fallback();
			}

			heldCount++;
			await new Promise<void>((resolve) => waiting.push(resolve));
			await route.fallback();
		},
	);

	return {
		/** Waits until at least one matching request has been made and is held. */
		waitForHeld: () =>
			expect.poll(() => heldCount, { timeout: 10_000 }).toBeGreaterThan(0),
		/** Lets the held requests through, and every later one. */
		release: () => {
			holding = false;
			for (const release of waiting) release();
		},
	};
}

/** What the router has in flight, e.g. `nav:loading:/badges/1 | fetcher[x]:loading:/notifications/seen`, empty when idle. */
export async function routerInFlight(page: Page) {
	const busy = await page
		.getByTestId("hydrated")
		.getAttribute("data-router-busy");

	return busy ?? "";
}
