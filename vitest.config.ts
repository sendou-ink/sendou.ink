import { defineConfig } from "vitest/config";

// kept out of vite.config.ts: no project uses the app's plugins, and loading and closing the
// React Router plugin there added ~3s to every Vitest start
export default defineConfig({
	test: {
		globalSetup: ["./scripts/ensure-test-db.ts"],
		projects: [
			"./vitest.unit.config.ts",
			"./vitest.unit-isolated.config.ts",
			"./vitest.browser.config.ts",
			"./vitest.browser-solid.config.ts",
			"./vitest.heavy.config.ts",
		],
	},
});
