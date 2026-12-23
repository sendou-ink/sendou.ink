/**
 * Runs the app's React Router style middleware (`({ request, url, context }, next)`) in the Solid
 * server's middleware chain, which fronts page renders, server function calls and resource routes
 * alike, so the request-scoped helpers (`getUser()`, `getLocale()`…) keep working unchanged. A loader
 * read or action call gets the page's URL as `url`, as React Router's `.data` request did.
 */

import type { StartMiddleware, StartRequestEvent } from "@solidjs/vite-plugin";
import {
	createRouterContextProvider,
	type RouterContextProvider,
} from "~/utils/http";
import { claimedPagePath } from "./page-path-header";
import { pageInfosMatching } from "./route-match";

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
					url: await pageUrlOfRouteCall(event.request, url),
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
 * The page URL a loader read (`/_server/data/<id>`) or action call (`/_server/<id>`) is made for, which
 * middleware such as the ban check's open paths decide by. Only taken from the request's page path header
 * when the function called is the loader or action of a route on that page or a root query (read on
 * every page), so a claimed page can't lend its exemption to another page's functions. The request's own
 * URL otherwise.
 */
async function pageUrlOfRouteCall(request: Request, url: URL) {
	const functionId = url.pathname.match(/^\/_server\/(?:data\/)?([^/]+)$/)?.[1];
	const pagePath = functionId ? claimedPagePath(request) : null;
	if (!functionId || !pagePath) return url;

	const pageUrl = new URL(pagePath, url.origin);
	const calledId = decodeURIComponent(functionId);
	const routeFunctions = await routeFunctionsOfPage(pageUrl.pathname);

	// by id: the registered function is the bare one, a module's export the reference wrapping it
	return routeFunctions.some((fn) => serverFunctionId(fn) === calledId)
		? pageUrl
		: url;
}

async function routeFunctionsOfPage(pathname: string) {
	const [{ routes }, { ROOT_QUERY_FUNCTIONS }] = await Promise.all([
		import("~/routes"),
		import("~/features/layout/api/root-queries"),
	]);

	return [
		...ROOT_QUERY_FUNCTIONS.map(({ read }) => read),
		...pageInfosMatching(routes, pathname).flatMap((info) => [
			info.load,
			info.act,
		]),
	];
}

function serverFunctionId(fn: unknown) {
	return (fn as { id?: unknown } | undefined)?.id;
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
