/// <reference types="filesystem-routing/types" />

import manifest, { type FileRouteLazyRef } from "virtual:file-routes";
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { resourcePatterns, routes } from "~/modules/page-routes/file-routes";
import { logger } from "~/utils/logger";
import { pagePatternsOf } from "~/utils/route-patterns";
import {
	type ResourceRouteModule,
	responseOf,
} from "./resource-route-handler.server";
import { matchResourcePattern } from "./resource-route-match";

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const METHODS = new Set(["GET", "HEAD", "OPTIONS", ...WRITE_METHODS]);

const pagePatterns = pagePatternsOf(routes);

const resourceRouteRefs = new Map(
	manifest
		.filter((entry) => !entry.page)
		.map((entry) => [entry.path, entry.$handlers as FileRouteLazyRef]),
);

/**
 * Answers requests to the resource routes (the public API, `/sse`, auth callbacks, images…) with the handler their
 * module exports for the method, inside the `middleware` it exports. An error the handler throws is logged and
 * answered with a 500, which goes through that middleware too.
 */
export const resourceRoutesMiddleware: StartMiddleware = async (
	event,
	next,
) => {
	const url = new URL(event.request.url);
	const match = matchResourceRoute(url.pathname);
	if (!match) return next();

	const method = event.request.method.toUpperCase();
	if (!METHODS.has(method)) return new Response(null, { status: 405 });

	const route = (await resourceRouteRefs
		.get(match.pattern)!
		.import()) as ResourceRouteModule;

	const respond = async () => {
		const handler = handlerOf(route, method);
		if (!handler) {
			return new Response(null, {
				status: WRITE_METHODS.has(method) ? 405 : 400,
			});
		}

		try {
			return await responseOf(handler, {
				request: event.request,
				url,
				params: match.params,
			});
		} catch (error) {
			if (!event.request.signal.aborted) logger.error(error);

			return new Response("Unexpected Server Error", { status: 500 });
		}
	};

	// a method without a handler goes through the middleware too, which answers e.g. a CORS preflight
	const chain = (route.middleware ?? []).reduceRight<() => Promise<Response>>(
		(inner, current) => async () => current(event, inner),
		respond,
	);

	return chain();
};

/**
 * The resource route a path is served by, if any.
 *
 * @internal
 */
export function matchResourceRoute(pathname: string) {
	return matchResourcePattern({ pathname, resourcePatterns, pagePatterns });
}

/** `GET` answers `HEAD` and `OPTIONS` too, and `POST` the write methods without a handler of their own. */
function handlerOf(route: ResourceRouteModule, method: string) {
	return (
		route[method as keyof Omit<ResourceRouteModule, "middleware">] ??
		(WRITE_METHODS.has(method) ? route.POST : route.GET)
	);
}
