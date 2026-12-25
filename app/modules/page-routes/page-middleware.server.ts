/**
 * Runs the `middleware` the page a document request renders exports, and before it that of the layouts it is below,
 * around the whole render, the root queries included: e.g. `fixedLanguageMiddleware("en")` of the broadcast overlays
 * sets the document's language. Comes after `resourceRoutesMiddleware`, which answers the resource routes.
 */
/// <reference types="filesystem-routing/types" />

import {
	type FileRouteLazyRef,
	type FileRouteTreeEntry,
	pageRoutes,
} from "virtual:file-routes";
import type { StartMiddleware } from "@solidjs/vite-plugin";
import { routerContextOf } from "~/modules/middleware/start-middleware.server";
import type { MiddlewareFunction } from "~/utils/http";
import {
	leafPatternMatch,
	pagePatternsOf,
	patternBelow,
} from "~/utils/route-patterns";
import { routes } from "./file-routes";

const pagePatterns = pagePatternsOf(routes);

const middlewareRefs = new Map(middlewareRefsByPattern(pageRoutes));

export const pageRouteMiddleware: StartMiddleware = async (event, next) => {
	const url = new URL(event.request.url);
	if (!isDocumentRequest(event.request, url)) return next();

	const page = leafPatternMatch(pagePatterns, url.pathname);
	const refs = page ? middlewareRefs.get(page.pattern) : undefined;
	if (!page || !refs?.length) return next();

	const modules = await Promise.all(refs.map((ref) => ref.import()));
	const middleware = modules.flatMap(
		(module) => module.middleware as MiddlewareFunction[],
	);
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
		!url.pathname.startsWith("/_server")
	);
}

/** Of routes sharing a pattern, a layout and its index page, the page's come last. */
function middlewareRefsByPattern(
	entries: FileRouteTreeEntry[],
	parentPattern = "",
	inherited: FileRouteLazyRef[] = [],
): Array<[pattern: string, refs: FileRouteLazyRef[]]> {
	return entries.flatMap((entry) => {
		const pattern = patternBelow(parentPattern, entry.path);
		const own = entry.$middleware as FileRouteLazyRef | undefined;
		const refs = own ? [...inherited, own] : inherited;

		return [
			[pattern, refs] as [string, FileRouteLazyRef[]],
			...middlewareRefsByPattern(entry.children ?? [], pattern, refs),
		];
	});
}
