/**
 * The route table, made of the route files (`app/features/<feature>/routes/`): the pages as the router's definitions
 * and the paths of the resource routes. The scan is `vite-file-routes.ts` at the repository's root.
 */
/// <reference types="filesystem-routing/types" />

import manifest, {
	type FileRouteLazyRef,
	type FileRouteTreeEntry,
	pageRoutes,
} from "virtual:file-routes";
import type { RouteDefinition } from "@solidjs/router";
import { fileRoutes } from "@solidjs/router/fs";
import { lazyModule } from "solid-js";
import { patternBelow } from "~/utils/route-patterns";
import { notFound, page, type RouteModule } from "./page";

export const routes: RouteDefinition[] = [
	...pagesOf(pageRoutes, fileRoutes(pageRoutes) as RouteDefinition[]),
	notFound(),
];

/**
 * Paths of the resource routes (route files without a page), which links reach with a document request instead of a
 * client navigation.
 */
export const resourcePatterns: string[] = manifest
	.filter((entry) => !entry.page)
	.map((entry) => entry.path);

function pagesOf(
	entries: FileRouteTreeEntry[],
	definitions: RouteDefinition[],
	parentPattern = "",
): RouteDefinition[] {
	return entries.map((entry, i) => {
		const definition = definitions[i];
		const { src, import: load } = entry.$component as FileRouteLazyRef;
		const pattern = patternBelow(parentPattern, entry.path);

		return {
			...definition,
			...page({
				...definition.info,
				id: src.replace(/^app\//, "").replace(/\.tsx.*$/, ""),
				path: entry.path,
				pattern,
				module: lazyModule(load as () => Promise<RouteModule>, src),
				component: definition.component!,
				preload: definition.preload,
				errorBoundary: Boolean(entry.hasErrorBoundary),
				children: entry.children
					? pagesOf(
							entry.children,
							definition.children as RouteDefinition[],
							pattern,
						)
					: undefined,
			}),
		};
	});
}
