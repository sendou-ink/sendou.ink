import type { RouteDefinition } from "@solidjs/router";
import { afterEach, describe, expect, test, vi } from "vitest";
import * as Redirect from "~/modules/redirects/core/Redirect";
import { pagePatternsOf } from "~/utils/route-patterns";

// the route table imports every page's queries and so all of the server code
const IMPORTS_ALL_ROUTES_TIMEOUT_MS = 120_000;

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

const routePatterns = async () => {
	const { routes, resourcePatterns } = await import("./routes");

	return [...pagePatternsOf(routes), ...resourcePatterns];
};

describe("routes", () => {
	test(
		"registers no dev tools route outside development",
		async () => {
			vi.stubEnv("DEV", false);

			const devPatterns = (await routePatterns()).filter((pattern) =>
				pattern.startsWith("/dev"),
			);

			expect(devPatterns).toEqual([]);
		},
		IMPORTS_ALL_ROUTES_TIMEOUT_MS,
	);

	test(
		"registers the dev tools routes in development",
		async () => {
			vi.stubEnv("DEV", true);

			expect(await routePatterns()).toContain("/dev/scenarios");
		},
		IMPORTS_ALL_ROUTES_TIMEOUT_MS,
	);

	test(
		"every route's pattern is its parent's pattern followed by its own path, without repeating the parent",
		async () => {
			vi.stubEnv("DEV", true);
			const { routes } = await import("./routes");

			expect(mismatchedPatternsOf(routes)).toEqual([]);
		},
		IMPORTS_ALL_ROUTES_TIMEOUT_MS,
	);

	test(
		"no page is matched at a redirected path: a link to it would show that page instead of being redirected",
		async () => {
			vi.stubEnv("DEV", true);
			const { routes } = await import("./routes");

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
				"./features/*/api/*-queries.ts",
				// a bare `GET` server function and no query, which only loads in a build
				"!./features/user-card/api/user-card-queries.ts",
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

function mismatchedPatternsOf(
	routes: RouteDefinition[],
	parentPattern = "",
): string[] {
	return routes.flatMap((route) => {
		const info = route.info?.page;
		const pattern = patternBelow(parentPattern, route);
		const mismatched =
			info && !info.notFound && info.pattern !== pattern ? [info.pattern] : [];

		return [
			...mismatched,
			...mismatchedPatternsOf(
				(route.children ?? []) as RouteDefinition[],
				pattern,
			),
		];
	});
}

/** The patterns the router matches: a route with children only matches through one of them. */
function leafPatternsOf(
	routes: RouteDefinition[],
	parentPattern = "",
): string[] {
	return routes.flatMap((route) => {
		const pattern = patternBelow(parentPattern, route);

		return route.children
			? leafPatternsOf(route.children as RouteDefinition[], pattern)
			: [pattern];
	});
}

function patternBelow(parentPattern: string, route: RouteDefinition) {
	return `${parentPattern}/${route.path ?? ""}`
		.replace(/\/+/g, "/")
		.replace(/(.)\/$/, "$1");
}
