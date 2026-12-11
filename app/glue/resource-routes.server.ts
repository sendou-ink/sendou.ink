/**
 * Serves the React Router resource routes (route modules without a component: the public API,
 * `/sse`, auth callbacks, images…) unchanged: matches the request against their patterns, runs the
 * `middleware` of their parent routes and calls `loader` for GET/HEAD and `action` otherwise.
 */
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { routerContextOf } from "./middleware.server";
import {
	pagePatterns,
	resourceRoutes,
} from "./resource-routes.generated.server";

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

const compiled = resourceRoutes
	.filter((route) => IS_DEV || !route.devOnly)
	.map((route) => ({ route, ...compilePattern(route.pattern) }))
	.sort((a, b) => b.score - a.score);
const compiledPagePatterns = pagePatterns.map(compilePattern);

export const resourceRouteMiddleware: StartMiddleware = async (event, next) => {
	const url = new URL(event.request.url);
	const match = matchResourceRoute(url.pathname);
	if (!match) return next();

	const module = (await match.route.load()) as RouteModule;
	const middleware = (await match.route.middleware()) as RouteMiddleware[];

	const isGet =
		event.request.method === "GET" || event.request.method === "HEAD";
	const handler = isGet ? module.loader : module.action;
	if (!handler) {
		return new Response(null, { status: isGet ? 404 : 405 });
	}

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

		try {
			return toResponse(await handler(args));
		} catch (error) {
			if (error instanceof Response) return error;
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

function toResponse(result: unknown): Response {
	if (result instanceof Response) return result;
	if (isDataWithResponseInit(result)) {
		return Response.json(result.data, result.init ?? undefined);
	}
	if (result === undefined || result === null) {
		return new Response(null, { status: 204 });
	}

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
