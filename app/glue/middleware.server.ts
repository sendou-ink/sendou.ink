/**
 * Runs the app's React Router style middleware (`({ request, url, context }, next)`) in the Solid
 * server's middleware chain, which fronts page renders, server function calls and resource routes
 * alike, so the request-scoped helpers (`getUser()`, `getLocale()`…) keep working unchanged. A loader
 * read gets the page's URL as `url`, as React Router's `.data` request did.
 */

import type { StartMiddleware, StartRequestEvent } from "@solidjs/vite-plugin";
import * as serverFunctions from "@solidjs/web/server-functions";
import { RouterContextProvider } from "react-router";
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
					url: await pageUrlOfLoaderRead(event.request, url),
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
 * The page URL a loader read (`/_server/data/<id>`) is made for, which middleware such as the ban
 * check's `/suspended` exemption decide by. Only taken from the request's page path header when the
 * function read is the loader of a route on that page (the root's being on every page), so a claimed
 * page can't lend its exemption to another page's loader. The request's own URL otherwise.
 */
async function pageUrlOfLoaderRead(request: Request, url: URL) {
	const functionId = url.pathname.match(/^\/_server\/data\/([^/]+)$/)?.[1];
	const pagePath = functionId ? claimedPagePath(request) : null;
	if (!functionId || !pagePath) return url;

	const pageUrl = new URL(pagePath, url.origin);
	const loaders = await loadersOfPage(pageUrl.pathname);

	const called = serverFunction(decodeURIComponent(functionId));

	return loaders.some((load) => load !== undefined && load === called)
		? pageUrl
		: url;
}

async function loadersOfPage(pathname: string) {
	const [{ routes }, rootRemote] = await Promise.all([
		import("~/routes.solid"),
		import("~/root.remote"),
	]);

	return [
		rootRemote.load,
		...pageInfosMatching(routes, pathname).map((info) => info.load),
	];
}

// a server-only export, which the browser types the Solid type check reads lack
const { getServerFunction } = serverFunctions as unknown as {
	getServerFunction: (id: string) => unknown;
};

function serverFunction(id: string) {
	try {
		return getServerFunction(id);
	} catch {
		return null;
	}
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
