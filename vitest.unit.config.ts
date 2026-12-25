import fs from "node:fs";
import solid from "@solidjs/vite-plugin";
import { configDefaults, defineConfig } from "vitest/config";
import { featureFileRoutes } from "./vite-file-routes.ts";

export const UNIT_TEST_GLOB = "**/*.test.{ts,tsx}";

export const UNIT_TEST_EXCLUDE = [
	...configDefaults.exclude,
	"e2e/**",
	"**/*.browser.test.{ts,tsx}",
	"**/*.heavy.test.{ts,tsx}",
	// golden-file suites live in vitest.heavy.config.ts; tests/logic/ needs no fixtures so stays here
	"app/features/scanner/tests/*.test.{ts,tsx}",
];

/**
 * Test files that replace modules with `vi.mock`. With the module cache shared across files
 * a mock would leak into (or miss) other files, so these run in the isolated project of
 * `vitest.unit-isolated.config.ts` instead.
 */
export const MODULE_MOCKING_TEST_FILES = fs
	.globSync(UNIT_TEST_GLOB, {
		exclude: (file) =>
			file === "node_modules" || file === ".git" || file === "build",
	})
	.map((file) => file.replaceAll("\\", "/"))
	.filter((file) => !/\.(browser|heavy)\.test\./.test(file))
	.filter((file) =>
		/\bvi\.(mock|doMock)\(/.test(fs.readFileSync(file, "utf8")),
	);

/** Config shared by the unit and unit-isolated projects. */
export function unitProjectConfig({
	name,
	include,
	exclude,
	isolate,
}: {
	name: string;
	include: string[];
	exclude: string[];
	isolate: boolean;
}) {
	return defineConfig({
		// server posture (`environment: "node"` below): SSR codegen and Solid's server build, for `renderToString`
		plugins: [featureFileRoutes({ devRoutes: true }), solid({ ssr: true })],
		define: {
			__GIT_COMMIT__: JSON.stringify(""),
		},
		test: {
			name,
			environment: "node",
			include,
			exclude: [...UNIT_TEST_EXCLUDE, ...exclude],
			setupFiles: ["./app/test-setup.ts"],
			// re-evaluating every file's module graph took ~85% of the run, so files share the cache
			isolate,
			// stylesheets read as text (the broadcast themes' `?raw` imports) instead of Vitest's empty stand-in
			css: { include: [/[?&]raw(?:&|$)/] },
			restoreMocks: true,
			unstubEnvs: true,
			unstubGlobals: true,
			deps: {
				optimizer: {
					// its 300 file barrel takes ~0.3s to load, paid again by every worker and isolated file
					ssr: { enabled: true, include: ["date-fns"] },
				},
			},
		},
		resolve: {
			tsconfigPaths: true,
		},
	});
}

export default unitProjectConfig({
	name: "unit",
	include: [UNIT_TEST_GLOB],
	exclude: MODULE_MOCKING_TEST_FILES,
	isolate: false,
});
