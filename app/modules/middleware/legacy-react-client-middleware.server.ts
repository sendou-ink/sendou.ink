import type { StartMiddleware } from "@solidjs/vite-plugin";
import { pagePatternOf } from "~/modules/page-routes/page-middleware.server";
import { flashToastCookie } from "~/utils/server-toast";

const RELOAD_DOCUMENT_HEADER = "X-Remix-Reload-Document";
const REDIRECT_HEADER = "X-Remix-Redirect";
const DATA_SUFFIX = ".data";
const UPDATED_MESSAGE = "sendou.ink was just updated. Please try again";

/**
 * Tabs opened before the move off React Router still run its client, which reads page data from
 * `<path>.data` and discovers routes through `/__manifest`. Neither exists anymore: both are answered the
 * way React Router tells its client to load the document again, which brings the tab onto the current app. A
 * submission is lost with it, which a toast after the load tells.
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

	const headers = new Headers({
		[REDIRECT_HEADER]: legacyReloadTarget(event.request),
		[RELOAD_DOCUMENT_HEADER]: "true",
		"Cache-Control": "no-store",
	});
	if (event.request.method !== "GET") {
		headers.set(
			"Set-Cookie",
			flashToastCookie({ message: UPDATED_MESSAGE, variant: "error" }),
		);
	}

	return new Response(null, { status: 204, headers });
};

/**
 * The page a React Router client's `.data` request should reload: the page the request reads, which a click on a link
 * is on its way to, or for a fetcher's request (a resource route's data, or a submission) the page it was made from
 * (`Referer`).
 *
 * @internal
 */
export function legacyReloadTarget(request: Request) {
	const url = new URL(request.url);
	const pathname =
		url.pathname.slice(0, -DATA_SUFFIX.length).replace(/\/_$/, "/") || "/";

	const isPageRead =
		request.method === "GET" && pagePatternOf(pathname) !== "*";
	const referer = URL.parse(request.headers.get("Referer") ?? "");
	if (!isPageRead && referer?.origin === url.origin) {
		return `${referer.pathname}${referer.search}`;
	}

	const search = new URLSearchParams(url.search);
	search.delete("_routes");
	const query = search.toString();

	return `${pathname}${query ? `?${query}` : ""}`;
}
