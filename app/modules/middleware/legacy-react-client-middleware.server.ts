import type { StartMiddleware } from "@solidjs/vite-plugin";

const RELOAD_DOCUMENT_HEADER = "X-Remix-Reload-Document";
const REDIRECT_HEADER = "X-Remix-Redirect";
const DATA_SUFFIX = ".data";

/**
 * Tabs opened before the move off React Router still run its client, which reads page data from
 * `<path>.data` and discovers routes through `/__manifest`. Neither exists anymore: both are answered the
 * way React Router tells its client to load the document again, which brings the tab onto the current app.
 */
export const legacyReactClientMiddleware: StartMiddleware = (event, next) => {
	const url = new URL(event.request.url);
	if (url.pathname === "/__manifest") {
		return new Response(null, {
			status: 204,
			headers: {
				[RELOAD_DOCUMENT_HEADER]: "true",
				"Cache-Control": "no-store",
			},
		});
	}
	if (!url.pathname.endsWith(DATA_SUFFIX)) return next();

	return new Response(null, {
		status: 204,
		headers: {
			[REDIRECT_HEADER]: legacyReloadTarget(
				url,
				event.request.headers.get("Referer"),
			),
			[RELOAD_DOCUMENT_HEADER]: "true",
			"Cache-Control": "no-store",
		},
	});
};

/**
 * The page a React Router client's `.data` request should reload: the page it was made from (`Referer`),
 * as a fetcher reads another route's data, or the page the request names when that is unknown.
 *
 * @internal
 */
export function legacyReloadTarget(url: URL, referer: string | null) {
	if (referer) {
		const refererUrl = URL.parse(referer);
		if (refererUrl?.origin === url.origin) {
			return `${refererUrl.pathname}${refererUrl.search}`;
		}
	}

	const pathname = url.pathname
		.slice(0, -DATA_SUFFIX.length)
		.replace(/\/_$/, "/");
	const search = new URLSearchParams(url.search);
	search.delete("_routes");
	const query = search.toString();

	return `${pathname || "/"}${query ? `?${query}` : ""}`;
}
