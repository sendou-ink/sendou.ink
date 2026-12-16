/**
 * Runs the `middleware` of the page a document request renders around the whole render, the root loader
 * included, as React Router runs a route's middleware around every loader of the request: e.g.
 * `fixedLanguageMiddleware("en")` of the broadcast overlays sets the document's language.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { pageMiddleware } from "~/resource-routes.server";
import { routes } from "~/routes";
import { routerContextOf } from "./middleware.server";
import { matchResourceRoute } from "./resource-routes.server";
import { leafPatternMatch, pagePatternsOf } from "./route-match";

type RouteMiddleware = (
	args: unknown,
	next: () => Promise<Response>,
) => unknown;

const pagePatterns = pagePatternsOf(routes);

/**
 * A middleware that throws or answers on its own is left to the loaders, which run it again and show
 * what it threw in the route's error boundary.
 */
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

	let rendered: Promise<Response> | undefined;
	const render = () => {
		rendered ??= next();
		return rendered;
	};
	const run = async (index: number): Promise<Response> => {
		const current = middleware[index];
		if (!current) return render();

		const response = await current(args, () => run(index + 1));
		return response instanceof Response ? response : run(index + 1);
	};

	try {
		const response = await run(0);
		return rendered ? response : render();
	} catch (error) {
		if (rendered) throw error;
		return render();
	}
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
