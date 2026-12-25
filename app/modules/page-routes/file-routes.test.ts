import type { RouteDefinition } from "@solidjs/router";
import { describe, expect, test } from "vitest";
import * as Redirect from "~/modules/redirects/core/Redirect";
import { patternBelow } from "~/utils/route-patterns";

// the route table imports every page's queries and so all of the server code
const IMPORTS_ALL_ROUTES_TIMEOUT_MS = 120_000;

describe("routes", () => {
	test(
		"no page is matched at a redirected path: a link to it would show that page instead of being redirected",
		async () => {
			const { routes } = await import("./file-routes");

			expect(
				leafPatternsOf(routes).filter((pathname) =>
					Redirect.resolve({ pathname }),
				),
			).toEqual([]);
		},
		IMPORTS_ALL_ROUTES_TIMEOUT_MS,
	);

	test(
		"no query's name starts with another's: the router revalidates by prefix, so naming one would refresh both",
		async () => {
			const queryModules = import.meta.glob<Record<string, unknown>>([
				"../../features/*/api/*-queries.ts",
				// a bare `GET` server function and no query, which only loads in a build
				"!../../features/user-card/api/user-card-queries.ts",
			]);

			const queries = new Set<{ key: string }>();
			for (const importModule of Object.values(queryModules)) {
				for (const exported of Object.values(await importModule())) {
					if (isQuery(exported)) queries.add(exported);
				}
			}
			const names = [...queries].map((query) => query.key);

			expect(names.length).toBeGreaterThan(0);
			expect(
				names.flatMap((name, i) =>
					names
						.filter((other, j) => i !== j && other.startsWith(name))
						.map((other) => `${name} < ${other}`),
				),
			).toEqual([]);
		},
		IMPORTS_ALL_ROUTES_TIMEOUT_MS,
	);
});

function isQuery(exported: unknown): exported is { key: string } {
	return (
		typeof exported === "function" &&
		"key" in exported &&
		typeof exported.key === "string"
	);
}

/** The patterns the router matches: a route with children only matches through one of them. */
function leafPatternsOf(
	routes: RouteDefinition[],
	parentPattern = "",
): string[] {
	return routes.flatMap((route) => {
		const pattern = patternBelow(parentPattern, route.path as string);

		return route.children
			? leafPatternsOf(route.children as RouteDefinition[], pattern)
			: [pattern];
	});
}
