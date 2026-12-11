/**
 * Runs the app's React Router style middleware (`({ request, url, context }, next)`) in the Solid
 * server's middleware chain, which fronts page renders, server function calls and resource routes
 * alike, so the request-scoped helpers (`getUser()`, `getLocale()`…) keep working unchanged.
 */
import type { StartMiddleware, StartRequestEvent } from "@solidjs/vite-plugin";
import { RouterContextProvider } from "react-router";

interface RouterMiddlewareArgs {
	request: Request;
	url: URL;
	params: Record<string, string>;
	context: RouterContextProvider;
}

type RouterMiddleware = (
	args: RouterMiddlewareArgs,
	next: () => Promise<Response>,
) => Response | Promise<Response> | undefined | Promise<undefined>;

const CONTEXT_KEY = "routerContext";

/** Wraps a React Router middleware for the Solid server's chain. */
export function fromRouterMiddleware(middleware: any): StartMiddleware {
	const routerMiddleware = middleware as RouterMiddleware;

	return async (event, next) => {
		const url = new URL(event.request.url);
		try {
			const response = await routerMiddleware(
				{
					request: event.request,
					url,
					params: {},
					context: routerContextOf(event),
				},
				() => next(),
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
 * A redirect a middleware throws at a server function call (e.g. a banned user's to `/suspended`) in the
 * transport's form, which the router follows as React Router follows one thrown at a `.data` request:
 * a plain 302 would be followed by `fetch` to an HTML page.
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

/** The React Router context object shared by the request's middleware, created on first use. */
export function routerContextOf(event: StartRequestEvent) {
	const locals = event.locals as Record<string, unknown>;
	let context = locals[CONTEXT_KEY] as RouterContextProvider | undefined;
	if (!context) {
		context = new RouterContextProvider();
		locals[CONTEXT_KEY] = context;
	}

	return context;
}
