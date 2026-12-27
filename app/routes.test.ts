import fs from "node:fs";
import nodePath from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

/** Without a page although inside one: only fetched as data or always redirecting. */
const PAGELESS_ROUTES = [
	"features/plus-voting/routes/plus.list.ts",
	"features/tournament-admin/routes/to.$id.admin.import-teams.ts",
	"features/tournament-subs/routes/to.$id.subs.tsx",
	"features/tournament/routes/to.$id.teams.$tid.comps.ts",
	"features/user-page/routes/u.$identifier.seasons.summary-graphic.ts",
];

const routeEntries = async () => {
	const { default: routes } = await import("./routes");

	const result: Array<{
		file: string;
		parentFiles: string[];
		pattern: string;
		path?: string;
		parentPattern: string;
	}> = [];
	const collect = (
		entries: Array<{ file: string; path?: string; children?: unknown[] }>,
		parentPattern: string,
		parentFiles: string[],
	) => {
		for (const entry of entries) {
			const pattern = entry.path
				? `${parentPattern}/${entry.path}`.replace(/\/+/g, "/")
				: parentPattern;
			result.push({
				file: entry.file,
				parentFiles,
				pattern,
				path: entry.path,
				parentPattern,
			});
			collect((entry.children ?? []) as typeof entries, pattern, [
				...parentFiles,
				entry.file,
			]);
		}
	};
	collect(routes, "", []);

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

	test("has a page for every route inside another page, without one its errors show a blank page", async () => {
		const pageless = (await routeEntries()).filter(
			({ file, parentFiles }) => parentFiles.some(hasPage) && !hasPage(file),
		);

		expect(
			pageless.map((entry) => entry.file).sort((a, b) => a.localeCompare(b)),
		).toEqual(PAGELESS_ROUTES);
	});
});

function hasPage(file: string) {
	const source = fs.readFileSync(
		nodePath.join(import.meta.dirname, file),
		"utf8",
	);

	return /^export (default\b|\{[^}]*\bdefault\b[^}]*\})/m.test(source);
}
