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
		(url) =>
			url.pathname.endsWith(".data") ||
			url.pathname === "/__manifest" ||
			url.pathname.startsWith("/_server/") ||
			url.pathname.startsWith("/assets/"),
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

/** A reload of the front page's loader data: React Router's `/_.data`, a Solid server function read. */
export function isFrontPageDataReload(request: Request, url: URL) {
	return (
		(request.method() === "GET" && url.pathname === "/_.data") ||
		url.pathname.startsWith("/_server/data/")
	);
}

/**
 * The client looking up a route it has not loaded yet: React Router asks `/__manifest` for the path, the
 * Solid build loads the route's module (`routeFile` as built, e.g. `badges._id`).
 */
export function isRouteLookup(
	url: URL,
	{ path, routeFile }: { path: string; routeFile: string },
) {
	return (
		(url.pathname === "/__manifest" &&
			(url.searchParams.get("paths") ?? "").includes(path)) ||
		(url.pathname.startsWith(`/assets/${routeFile}.solid-`) &&
			url.pathname.endsWith(".js"))
	);
}
