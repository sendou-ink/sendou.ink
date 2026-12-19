import type { MiddlewareFunction } from "./http";
import { safeReturnTo } from "./remix.server";
import { runWithRequestContext } from "./request-context.server";

// TODO: this is only needed for our current hacky toast setup, once a proper one in place this middleware can be deleted
/** A mutation server function call's toast redirects go back to the page it was called from (its same-site `Referer`). */
export const requestContextMiddleware: MiddlewareFunction<Response> = (
	{ request, url },
	next,
) => {
	const isMutationCall =
		request.method === "POST" && url.pathname.startsWith("/_server");
	const pagePath = isMutationCall ? submitterPath(request, url) : null;

	return runWithRequestContext(
		{ url: pagePath ? new URL(pagePath, url.origin) : url },
		() => next(),
	);
};

function submitterPath(request: Request, url: URL) {
	const referer = request.headers.get("Referer");
	if (!referer || !URL.canParse(referer)) return null;

	const refererUrl = new URL(referer);
	if (refererUrl.host !== url.host) return null;

	return safeReturnTo(`${refererUrl.pathname}${refererUrl.search}`);
}
