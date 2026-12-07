import type { StartMiddleware } from "@solidjs/vite-plugin";

const DEFAULT_CACHE_CONTROL = "private, no-cache";

/** Every response defaults to private so a CDN never caches user data. */
export const cacheControlMiddleware: StartMiddleware = async (_event, next) => {
	const response = await next();
	if (!response.headers.has("Cache-Control")) {
		response.headers.set("Cache-Control", DEFAULT_CACHE_CONTROL);
	}

	return response;
};
