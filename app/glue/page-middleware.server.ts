/**
 * Runs the `middleware` of the page a document request renders around the whole render, the root loader
 * included, as React Router runs a route's middleware around every loader of the request: e.g.
 * `fixedLanguageMiddleware("en")` of the broadcast overlays sets the document's language.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { routerContextOf } from "./middleware.server";
import {
	pageMiddleware,
	pagePatterns,
} from "./resource-routes.generated.server";
import { matchResourceRoute } from "./resource-routes.server";
import { leafPatternMatch } from "./route-match";

export interface PageMiddleware {
	pattern: string;
	/** The `middleware` of the page route and its parents, outermost first. */
	middleware: () => Promise<unknown[]>;
}

type RouteMiddleware = (
	args: unknown,
	next: () => Promise<Response>,
) => unknown;

const middlewareByPattern = new Map(
	pageMiddleware.map((entry) => [entry.pattern, entry]),
);

/**
 * A middleware that throws or answers on its own is left to the loaders, which run it again and show
 * what it threw in the route's error boundary.
 */
export const pageRouteMiddleware: StartMiddleware = async (event, next) => {
	const url = new URL(event.request.url);
	if (!isDocumentRequest(event.request, url)) return next();

	const page = leafPatternMatch(pagePatterns, url.pathname);
	const entry = page ? middlewareByPattern.get(page.pattern) : undefined;
	if (!page || !entry) return next();

	const middleware = (await entry.middleware()) as RouteMiddleware[];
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

function isDocumentRequest(request: Request, url: URL) {
	return (
		(request.method === "GET" || request.method === "HEAD") &&
		!url.pathname.startsWith("/_server") &&
		!matchResourceRoute(url.pathname)
	);
}
