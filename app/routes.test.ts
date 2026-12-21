import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

const routeEntries = async () => {
	const { default: routes } = await import("./routes");

	const result: Array<{
		pattern: string;
		path?: string;
		parentPattern: string;
	}> = [];
	const collect = (
		entries: Array<{ path?: string; children?: unknown[] }>,
		parentPattern: string,
	) => {
		for (const entry of entries) {
			const pattern = entry.path
				? `${parentPattern}/${entry.path}`.replace(/\/+/g, "/")
				: parentPattern;
			result.push({ pattern, path: entry.path, parentPattern });
			collect((entry.children ?? []) as typeof entries, pattern);
		}
	};
	collect(routes, "");

	return result;
};

const routePaths = async () =>
	(await routeEntries()).map((entry) => entry.pattern);

describe("routes", () => {
	test("registers no dev tools route outside development", async () => {
		vi.stubEnv("NODE_ENV", "production");

		const devPaths = (await routePaths()).filter((path) =>
			path.startsWith("/dev"),
		);

		expect(devPaths).toEqual([]);
	});

	test("registers the dev tools routes in development", async () => {
		vi.stubEnv("NODE_ENV", "development");

		expect(await routePaths()).toContain("/dev/scenarios");
	});

	test("nests no route with an absolute path under a route with a path, which would repeat the parent in its pattern", async () => {
		vi.stubEnv("NODE_ENV", "development");

		const absoluteNested = (await routeEntries()).filter(
			(entry) => entry.parentPattern !== "" && entry.path?.startsWith("/"),
		);

		expect(absoluteNested.map((entry) => entry.pattern)).toEqual([]);
	});
});
