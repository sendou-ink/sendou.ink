import type { StartMiddleware } from "@solidjs/vite-plugin";

/** Answers a build asset that isn't there, e.g. one of an earlier deploy, without rendering the 404 page. One that exists is served before any middleware. */
export const missingAssetMiddleware: StartMiddleware = (event, next) => {
	if (!new URL(event.request.url).pathname.startsWith("/assets/"))
		return next();

	return new Response(null, {
		status: 404,
		headers: { "Cache-Control": "no-store" },
	});
};
