/**
 * Runs the app's middleware (`MiddlewareFunction` of `~/utils/http`: `({ request, url, context }, next)`) in the
 * Solid server's middleware chain, which fronts page renders, server function calls and resource routes alike. A read
 * of a root query gets the URL of the page it is made for as `url`.
 */
import type { StartMiddleware, StartRequestEvent } from "@solidjs/vite-plugin";
import { calledServerFunctionId } from "~/modules/server-functions/called-function";
import { claimedPagePath } from "~/modules/server-functions/page-path-header";
import {
	createRouterContextProvider,
	type MiddlewareFunction,
	type RouterContextProvider,
} from "~/utils/http";

const CONTEXT_KEY = "routerContext";

/** Wraps one of the app's middleware for the Solid server's chain. */
export function asStartMiddleware(
	middleware: MiddlewareFunction<Response>,
): StartMiddleware {
	return async (event, next) => {
		const url = new URL(event.request.url);
		try {
			const response = await middleware(
				{
					request: event.request,
					url: await pageUrlOfRootQuery(event.request, url),
					params: {},
					pattern: "*",
					context: routerContextOf(event),
				},
				async () => next(),
			);

			return response ?? next();
		} catch (error) {
			const redirect =
				error instanceof Response && url.pathname.startsWith("/_server")
					? asServerFunctionRedirect(error, url)
					: null;
			if (redirect) return redirect;
			throw error;
		}
	};
}

/**
 * The page URL a root query is read for, which middleware such as the ban check's open paths and the language of the
 * page's search params decide by. Only taken from the request's page path header for the root queries, which every
 * page reads, so a claimed page can't lend its exemption to another page's functions. The request's own URL otherwise.
 */
async function pageUrlOfRootQuery(request: Request, url: URL) {
	const calledId = calledServerFunctionId(url);
	const pagePath = calledId ? claimedPagePath(request) : null;
	if (!pagePath) return url;

	const { ROOT_QUERY_FUNCTIONS } = await import(
		"~/features/layout/api/root-queries"
	);
	// by id: the registered function is the bare one, a module's export the reference wrapping it
	const isRootQuery = ROOT_QUERY_FUNCTIONS.some(
		({ read }) => (read as { id?: string }).id === calledId,
	);

	return isRootQuery ? new URL(pagePath, url.origin) : url;
}

/**
 * A redirect a middleware throws at a server function call (e.g. a banned user's to `/suspended`) in the
 * transport's form, which the router follows: a plain 302 would be followed by `fetch` to an HTML page.
 */
function asServerFunctionRedirect(response: Response, url: URL) {
	const location = response.headers.get("Location");
	if (!location || response.status < 300 || response.status >= 400) {
		return null;
	}

	const headers = new Headers();
	for (const cookie of response.headers.getSetCookie()) {
		headers.append("Set-Cookie", cookie);
	}
	headers.set(
		"X-Server-Function-Redirect",
		`${response.status} ${new URL(location, url)}`,
	);

	return new Response(null, { status: 200, headers });
}

/** The context object shared by the request's middleware, created on first use. */
export function routerContextOf(event: StartRequestEvent) {
	const locals = event.locals as Record<string, unknown>;
	let context = locals[CONTEXT_KEY] as RouterContextProvider | undefined;
	if (!context) {
		context = createRouterContextProvider();
		locals[CONTEXT_KEY] = context;
	}

	return context;
}
