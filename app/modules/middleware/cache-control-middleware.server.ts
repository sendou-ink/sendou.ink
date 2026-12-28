import type { StartMiddleware } from "@solidjs/vite-plugin";

const DEFAULT_CACHE_CONTROL = "private, no-cache";

/**
 * Every response defaults to private so a CDN never caches user data. A page document always is: the router
 * copies the `Cache-Control` of a query the page read with `respond()` onto it, and the document carries the
 * user's data whatever the query's answer did. A response setting a cookie (a refreshed session) is never
 * left to a shared cache either.
 */
export const cacheControlMiddleware: StartMiddleware = async (_event, next) => {
	const response = await next();
	const cacheControl = response.headers.get("Cache-Control");
	if (
		cacheControl === null ||
		isDocument(response) ||
		(isSharedCacheable(cacheControl) && response.headers.has("Set-Cookie"))
	) {
		response.headers.set("Cache-Control", DEFAULT_CACHE_CONTROL);
	}

	return response;
};

function isDocument(response: Response) {
	return response.headers.get("Content-Type")?.startsWith("text/html") ?? false;
}

function isSharedCacheable(cacheControl: string) {
	return /\b(public|s-maxage)\b/i.test(cacheControl);
}
