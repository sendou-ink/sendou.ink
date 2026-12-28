import { defineConfig } from "vitest/config";

// kept out of vite.config.ts: the projects don't run the app's plugins (the browser project has its own
// Solid plugin setup)
export default defineConfig({
	test: {
		globalSetup: ["./scripts/ensure-test-db.ts"],
		projects: [
			"./vitest.unit.config.ts",
			"./vitest.unit-isolated.config.ts",
			"./vitest.browser.config.ts",
			"./vitest.heavy.config.ts",
		],
	},
});
