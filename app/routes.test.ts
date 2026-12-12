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
});
