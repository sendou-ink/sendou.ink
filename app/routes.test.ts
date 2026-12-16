import type { RouteDefinition } from "@solidjs/router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { pagePatternsOf } from "./glue/route-match";

// the route table imports every route's remote module and so all of the server code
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
});

function mismatchedPatternsOf(
	routes: RouteDefinition[],
	parentPattern = "",
): string[] {
	return routes.flatMap((route) => {
		const info = route.info?.page;
		const pattern = `${parentPattern}/${route.path ?? ""}`
			.replace(/\/+/g, "/")
			.replace(/(.)\/$/, "$1");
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
