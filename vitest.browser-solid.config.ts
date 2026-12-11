import path from "node:path";
import solid from "@solidjs/vite-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { cssModulesLayer } from "./vite-css-plugins.ts";

const headless = process.env.BROWSER_HEADLESS === "true";

/** Browser tests of the Solid twins (`*.browser.test.solid.tsx`), resolving twins first as the Solid build does. */
export default defineConfig({
	cacheDir: "node_modules/.vite-solid-test",
	plugins: [
		cssModulesLayer(),
		// remote modules ("use server") compile to client references, keeping loaders out of the browser
		solid({
			serverFunctions: {
				filter: { include: ["app/**/*.ts", "app/**/*.tsx"] },
				devMiddleware: false,
			},
		}),
	],
	define: {
		"process.env.NODE_ENV": JSON.stringify("test"),
	},
	test: {
		name: "browser-solid",
		include: ["**/*.browser.test.solid.{ts,tsx}"],
		browser: {
			provider: playwright(),
			enabled: true,
			headless,
			instances: [{ browser: "chromium" }],
		},
		css: {
			include: /.+/,
		},
		setupFiles: ["./app/browser-test-setup.solid.ts"],
	},
	resolve: {
		extensions: [
			".solid.tsx",
			".solid.ts",
			".mjs",
			".js",
			".mts",
			".ts",
			".jsx",
			".tsx",
			".json",
		],
		alias: [{ find: /^~\//, replacement: `${path.resolve("app")}/` }],
	},
});
