import path from "node:path";
import solid from "@solidjs/vite-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import { cssModulesLayer } from "./vite-css-plugins.ts";

const headless = process.env.BROWSER_HEADLESS === "true";

export default defineConfig({
	// apart from the dev server's, which re-optimizing one would invalidate
	cacheDir: "node_modules/.vite-browser-test",
	plugins: [
		cssModulesLayer(),
		// "use server" modules compile to client references, keeping server code out of the browser
		solid({
			serverFunctions: {
				filter: { include: ["app/**/*.ts", "app/**/*.tsx"] },
				devMiddleware: false,
			},
		}),
	],
	// only imported dynamically, finding it in the middle of a run would reload the tests
	optimizeDeps: { include: ["@solidjs/diagnostics", "@zumer/snapdom"] },
	define: {
		"process.env.NODE_ENV": JSON.stringify("test"),
		__GIT_COMMIT__: JSON.stringify(""),
	},
	test: {
		name: "browser",
		include: ["**/*.browser.test.{ts,tsx}"],
		browser: {
			provider: playwright(),
			enabled: true,
			headless,
			instances: [{ browser: "chromium" }],
		},
		css: {
			include: /.+/,
		},
		setupFiles: ["./app/browser-test-setup.ts"],
	},
	resolve: {
		alias: [{ find: /^~\//, replacement: `${path.resolve("app")}/` }],
	},
});
