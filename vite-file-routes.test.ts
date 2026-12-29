import fs from "node:fs";
import path from "node:path";
import {
	analyzeModule,
	getExportName,
	HTTP_METHODS,
	type ModuleRef,
	type RouteManifestEntry,
	stripRouteGroups,
} from "filesystem-routing";
import { describe, expect, test } from "vitest";
import { patternBelow } from "~/utils/route-patterns";
import { FeatureFileRouter } from "./vite-file-routes";

/** What the app reads of a route file. */
const ROUTE_EXPORTS = new Set<string>([
	...HTTP_METHODS,
	"default",
	"route",
	"breadcrumb",
	"ErrorBoundary",
	"middleware",
]);

const ROUTE_FILES = fs
	.globSync("app/features/*/routes/*.{ts,tsx}")
	.filter((file) => !/\.test\.tsx?$/.test(file));

describe("FeatureFileRouter", () => {
	test("makes a route of its own of every route file", async () => {
		const routes = await routesOf({ devRoutes: true, isServer: true });

		expect(new Set(routes.map(sourceOf))).toEqual(
			new Set(ROUTE_FILES.map((file) => path.resolve(file))),
		);
	});

	test("leaves the dev only routes out of production builds", async () => {
		const patternsOf = async (devRoutes: boolean) =>
			(await routesOf({ devRoutes, isServer: true })).map(patternOf);

		const devPatterns = await patternsOf(true);
		const patterns = await patternsOf(false);

		expect(devPatterns).toEqual(
			expect.arrayContaining(["/dev/scenarios", "/admin/og-images"]),
		);
		expect(patterns).not.toContain("/admin/og-images");
		expect(patterns.filter((pattern) => /^\/dev\b/.test(pattern))).toEqual([]);
	});

	test("the patterns a route file names are the one of its file name", async () => {
		const routes = await routesOf({ devRoutes: true, isServer: true });

		expect(
			routes.flatMap((route) => {
				const source = fs.readFileSync(sourceOf(route), "utf8");
				const named = source.matchAll(
					/(?:defineFileRoute\(\s*|RouteProps<\s*)"([^"]+)"/g,
				);

				return [...named]
					.map((match) => match[1])
					.filter((pattern) => pattern !== patternOf(route))
					.map((pattern) => `${sourceOf(route)}: ${pattern}`);
			}),
		).toEqual([]);
	});

	test("gives the client no reference to server code", async () => {
		const routes = await routesOf({ devRoutes: true, isServer: false });

		expect(
			routes.filter(
				(route) =>
					route.$handlers ||
					route.$middleware ||
					route.$component?.pick.includes("middleware"),
			),
		).toEqual([]);
	});

	test("no route file has an export the app doesn't read, shared components aside", () => {
		const isComponent = (name: string) => /^[A-Z].*[a-z]/.test(name);

		expect(
			ROUTE_FILES.flatMap((file) =>
				analyzeModule(file)
					.map(getExportName)
					.filter((name) => !ROUTE_EXPORTS.has(name) && !isComponent(name))
					.map((name) => `${file}: ${name}`),
			),
		).toEqual([]);
	});

	// the router loads a route file as a module of its own, another file importing it gets a second instance
	test("no route file exports a context", () => {
		expect(
			ROUTE_FILES.filter((file) =>
				/^export const \w+\s*=\s*createContext\b/m.test(
					fs.readFileSync(file, "utf8"),
				),
			),
		).toEqual([]);
	});

	test("every route file of the public API exports the middleware authorizing it", async () => {
		const routes = await routesOf({ devRoutes: true, isServer: true });
		const publicApiRoutes = routes.filter((route) =>
			sourceOf(route).includes("/api-public/"),
		);

		expect(publicApiRoutes.length).toBeGreaterThan(0);
		expect(
			publicApiRoutes.filter(
				(route) =>
					!(route.$handlers as ModuleRef).pick.includes("middleware") ||
					!fs
						.readFileSync(sourceOf(route), "utf8")
						.includes("export const middleware = publicApiMiddleware;"),
			),
		).toEqual([]);
	});
});

function routesOf(
	options: ConstructorParameters<typeof FeatureFileRouter>[0],
): Promise<RouteManifestEntry[]> {
	return new FeatureFileRouter(options).getRoutes();
}

function sourceOf(route: RouteManifestEntry) {
	return (route.$component ?? (route.$handlers as ModuleRef)).src;
}

function patternOf(route: RouteManifestEntry) {
	return patternBelow("", stripRouteGroups(route.path));
}
