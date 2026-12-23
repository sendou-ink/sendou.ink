/**
 * Runs the `middleware` of the page a document request renders around the whole render, the root queries
 * included, as React Router runs a route's middleware around every loader of the request: e.g.
 * `fixedLanguageMiddleware("en")` of the broadcast overlays sets the document's language.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { matchResourceRoute } from "~/modules/resource-routes/resource-routes-middleware.server";
import { pageMiddleware } from "~/resource-routes.server";
import { routes } from "~/routes";
import { leafPatternMatch, pagePatternsOf } from "~/utils/route-patterns";
import { routerContextOf } from "./middleware.server";

type RouteMiddleware = (
	args: unknown,
	next: () => Promise<Response>,
) => unknown;

const pagePatterns = pagePatternsOf(routes);

export const pageRouteMiddleware: StartMiddleware = async (event, next) => {
	const url = new URL(event.request.url);
	if (!isDocumentRequest(event.request, url)) return next();

	const page = leafPatternMatch(pagePatterns, url.pathname);
	const middlewareOfPage = page ? pageMiddleware[page.pattern] : undefined;
	if (!page || !middlewareOfPage) return next();

	const middleware = (await middlewareOfPage()) as RouteMiddleware[];
	const args = {
		request: event.request,
		params: page.params,
		url,
		context: routerContextOf(event),
		pattern: page.pattern,
	};

	const run = async (index: number): Promise<Response> => {
		const current = middleware[index];
		if (!current) return next();

		const response = await current(args, () => run(index + 1));
		return response instanceof Response ? response : run(index + 1);
	};

	return run(0);
};

/** The full pattern of the page route the path matches (e.g. `/u/:identifier/builds`), `*` when none does. */
export function pagePatternOf(pathname: string) {
	return leafPatternMatch(pagePatterns, pathname)?.pattern ?? "*";
}

function isDocumentRequest(request: Request, url: URL) {
	return (
		(request.method === "GET" || request.method === "HEAD") &&
		!url.pathname.startsWith("/_server") &&
		!matchResourceRoute(url.pathname)
	);
}
