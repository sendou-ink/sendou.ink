/**
 * Serves the React Router resource routes (route modules without a component: the public API,
 * `/sse`, auth callbacks, images…) unchanged: matches the request against their patterns, runs the
 * `middleware` of their parent routes and calls `loader` for GET/HEAD and `action` otherwise.
 * A form posted to a page without JavaScript runs that page's action, as React Router's document POST.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { routes } from "~/routes.solid";
import { routerContextOf } from "./middleware.server";
import {
	pagePatterns,
	resourceRoutes,
} from "./resource-routes.generated.server";
import { leafPageMatch } from "./route-match";
import { isRouteErrorValue } from "./types";

type RouteModule = {
	loader?: (args: unknown) => unknown;
	action?: (args: unknown) => unknown;
};

type RouteMiddleware = (
	args: unknown,
	next: () => Promise<Response>,
) => unknown;

export interface ResourceRoute {
	pattern: string;
	devOnly: boolean;
	load: () => Promise<unknown>;
	/** The `middleware` of the route's parents, outermost first. */
	middleware: () => Promise<unknown[]>;
}

const IS_DEV = process.env.NODE_ENV === "development";
const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const VALID_METHODS = new Set(["GET", "HEAD", "OPTIONS", ...MUTATION_METHODS]);

const compiled = resourceRoutes
	.filter((route) => IS_DEV || !route.devOnly)
	.map((route) => ({ route, ...compilePattern(route.pattern) }))
	.sort((a, b) => b.score - a.score);
const compiledPagePatterns = pagePatterns.map(compilePattern);

export const resourceRouteMiddleware: StartMiddleware = async (event, next) => {
	const url = new URL(event.request.url);
	const match = matchResourceRoute(url.pathname);
	if (!match) {
		if (isDocumentPost(event.request, url)) {
			return (await submitPageAction(event.request, url)) ?? next();
		}
		return next();
	}

	const module = (await match.route.load()) as RouteModule;
	const middleware = (await match.route.middleware()) as RouteMiddleware[];

	const method = event.request.method.toUpperCase();
	if (!VALID_METHODS.has(method)) return new Response(null, { status: 405 });
	const isMutation = MUTATION_METHODS.has(method);
	const handler = isMutation ? module.action : module.loader;

	const args = {
		request: event.request,
		params: match.params,
		url,
		context: routerContextOf(event),
		pattern: match.route.pattern,
	};

	const run = async (index: number): Promise<Response> => {
		const current = middleware[index];
		if (current) {
			const response = await current(args, () => run(index + 1));
			return response instanceof Response ? response : run(index + 1);
		}

		// as React Router, the route's middleware runs even when the method has no handler (CORS preflight)
		if (!handler) return new Response(null, { status: isMutation ? 405 : 400 });
		try {
			return toResponse(await handler(args));
		} catch (error) {
			if (error instanceof Response) return error;
			if (isDataWithResponseInit(error)) return toResponse(error);
			throw error;
		}
	};

	return run(0);
};

/** The resource route a path is served by, if any. */
export function matchResourceRoute(pathname: string) {
	for (const candidate of compiled) {
		const result = candidate.regex.exec(pathname);
		if (!result) continue;
		// ranked like React Router: e.g. the page `/user-card/edit` over the resource route `/user-card/:id`
		if (
			compiledPagePatterns.some(
				(page) => page.score > candidate.score && page.regex.test(pathname),
			)
		) {
			return null;
		}

		const params: Record<string, string> = {};
		for (const [i, name] of candidate.paramNames.entries()) {
			const value = result[i + 1];
			if (value !== undefined) params[name] = decodeURIComponent(value);
		}

		return { route: candidate.route, params };
	}

	return null;
}

/** React Router's resource route answer: a string as text, anything else (`null` included) as JSON. */
function toResponse(result: unknown): Response {
	if (result instanceof Response) return result;
	if (isDataWithResponseInit(result)) {
		return Response.json(result.data, result.init ?? undefined);
	}
	if (typeof result === "string") return new Response(result);

	return Response.json(result);
}

function isDataWithResponseInit(
	value: unknown,
): value is { data: unknown; init: ResponseInit | null } {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as { type?: string }).type === "DataWithResponseInit"
	);
}

function compilePattern(pattern: string) {
	const paramNames: string[] = [];
	let score = 0;
	const segments = pattern.split("/").filter(Boolean);
	const regexSource = segments
		.map((segment) => {
			if (segment === "*") {
				paramNames.push("*");
				score -= 2;
				return "(?:/(.*))?";
			}
			const param = segment.match(/^:([\w-]+)(\?)?$/);
			if (param) {
				paramNames.push(param[1]);
				score += 3;
				return param[2] ? "(?:/([^/]+))?" : "/([^/]+)";
			}
			score += 10;
			return `/${escapeRegex(segment)}`;
		})
		.join("");

	return {
		regex: new RegExp(`^${regexSource || "/"}/?$`),
		paramNames,
		score,
	};
}

function escapeRegex(value: string) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isDocumentPost(request: Request, url: URL) {
	return (
		request.method === "POST" &&
		!url.pathname.startsWith("/_server") &&
		/^(application\/x-www-form-urlencoded|multipart\/form-data)/.test(
			request.headers.get("Content-Type") ?? "",
		)
	);
}

/**
 * Runs the action of the page route a no-JS form posted to (an index route for `?index`): its redirect is the
 * answer, otherwise the page is shown again with a GET. `null` when the page has no action.
 * A thrown error response answers with its status.
 */
async function submitPageAction(request: Request, url: URL) {
	const search = new URLSearchParams(url.search);
	const target = leafPageMatch(routes, url.pathname, {
		index: search.has("index"),
	});
	const act = target?.info.act;
	if (!target || !act) return null;

	search.delete("index");
	const pagePath = `${url.pathname}${search.size > 0 ? `?${search}` : ""}`;

	let result: unknown;
	try {
		result = await act({
			params: target.params,
			pagePath,
			// biome-ignore lint/plugin: the glue hands the posted form to the route's own action, which parses it
			body: await request.formData(),
		});
	} catch (error) {
		if (error instanceof Response) return error;
		throw error;
	}

	// React Router would render the error boundary: the status and the error, without the page around it
	if (isRouteErrorValue(result)) {
		const { status, statusText, data } = result.__routeError;
		return new Response(
			typeof data === "string" ? data : statusText || String(status),
			{ status },
		);
	}

	return new Response(null, { status: 303, headers: { Location: pagePath } });
}
