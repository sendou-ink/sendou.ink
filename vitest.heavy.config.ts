import { configDefaults, defineConfig } from "vitest/config";

// The tests too slow or too demanding for `checks` and CI, run by hand with `pnpm test:heavy`:
// the scanner golden-file suite (@napi-rs/canvas) over app/features/scanner/tests/fixtures, whose
// game icons come from a sibling sendou-ink/assets checkout, and any `*.heavy.test.ts` file.
// The scanner's other fixture-free logic tests in app/features/scanner/tests/logic run in the
// unit project.
export default defineConfig({
	test: {
		name: "heavy",
		include: [
			"app/features/scanner/tests/*.test.{ts,tsx}",
			"**/*.heavy.test.{ts,tsx}",
		],
		exclude: [...configDefaults.exclude, "**/*.browser.test.{ts,tsx}"],
		// the fixture sweeps are heavy
		testTimeout: 120_000,
		hookTimeout: 120_000,
	},
	resolve: {
		tsconfigPaths: true,
	},
});
