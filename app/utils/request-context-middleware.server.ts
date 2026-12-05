import type { Params } from "react-router";
import { safeReturnTo } from "./remix.server";
import { runWithRequestContext } from "./request-context.server";

type MiddlewareArgs = {
	request: Request;
	url: URL;
	params: Params<string>;
	context: unknown;
};

type MiddlewareFn = (
	args: MiddlewareArgs,
	next: () => Promise<Response>,
) => Promise<Response>;

// TODO: this is only needed for our current hacky toast setup, once a proper one in place this middleware can be deleted
export const requestContextMiddleware: MiddlewareFn = ({ url }, next) =>
	runWithRequestContext({ url }, () => next());

/**
 * For a route of actions with no page of its own, submitted to from other pages: the toast redirects of a submission
 * go back to the page it came from (its same-site `Referer`), to `fallbackPath` without one.
 */
export function submitterPageContextMiddleware(
	fallbackPath: (params: Params<string>) => string,
): MiddlewareFn {
	return ({ request, url, params }, next) => {
		if (request.method === "GET") return next();

		return runWithRequestContext(
			{
				url: new URL(
					submitterPath(request, url) ?? fallbackPath(params),
					url.origin,
				),
			},
			() => next(),
		);
	};
}

function submitterPath(request: Request, url: URL) {
	const referer = request.headers.get("Referer");
	if (!referer || !URL.canParse(referer)) return null;

	const refererUrl = new URL(referer);
	if (refererUrl.host !== url.host) return null;

	return safeReturnTo(`${refererUrl.pathname}${refererUrl.search}`);
}
