/**
 * Builds both apps for measurement: snapshots the working tree (uncommitted changes included) into one
 * directory per app under the work dir, links `node_modules`, writes a production `.env` and runs the
 * app's production build there. The repo's own `build/` and `dist/` (the e2e builds) are never touched.
 *
 * node scripts/perf/build.ts [--only=react|solid]
 *
 * The build is never an e2e build: `VITE_E2E_TEST_RUN` is removed from the environment.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { APPS, type AppName, appDir, REPO_ROOT, workDir } from "./workspace.ts";

const SNAPSHOT_ITEMS = [
	"app",
	"public",
	"locales",
	"content",
	"changelog",
	"migrations",
	"patches",
	"types",
	"scripts",
	"package.json",
	"tsconfig.json",
	"tsconfig.solid.json",
	"vite.config.ts",
	"vite.solid.config.ts",
	"vite-css-plugins.ts",
	"vite-i18n-plugin.ts",
];
const SNAPSHOT_EXCLUDES = [
	"app/features/scanner/tests/fixtures",
	"scripts/output",
	"scripts/badge",
	"scripts/dicts",
	"**/__screenshots__",
	"*.tmp.*",
];
/** The package.json `build` / `build:solid` scripts, run without pnpm (the snapshot has no lockfile). */
const BUILD_COMMANDS: Record<AppName, string[][]> = {
	react: [
		["node", "scripts/generate-translation-usage.ts"],
		["node_modules/.bin/react-router", "build"],
	],
	solid: [
		["node_modules/.bin/vite", "build", "--config", "vite.solid.config.ts"],
	],
};

const { values } = parseArgs({
	options: { only: { type: "string" } },
});
const apps = values.only ? [values.only as AppName] : [...APPS];

for (const app of apps) {
	const startedAt = Date.now();
	snapshot(app);
	build(app);
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(
		`${app}: built in ${((Date.now() - startedAt) / 1000).toFixed(0)} s → ${appDir(app)}`,
	);
}

function snapshot(app: AppName) {
	const target = appDir(app);
	fs.mkdirSync(target, { recursive: true });
	execFileSync(
		"rsync",
		[
			"-a",
			"--delete",
			...SNAPSHOT_EXCLUDES.map((pattern) => `--exclude=${pattern}`),
			...SNAPSHOT_ITEMS.map((item) => path.join(REPO_ROOT, item)),
			`${target}/`,
		],
		{ stdio: "inherit" },
	);
	const modulesLink = path.join(target, "node_modules");
	if (!fs.existsSync(modulesLink)) {
		fs.symlinkSync(path.join(REPO_ROOT, "node_modules"), modulesLink);
	}
	fs.writeFileSync(path.join(target, ".env"), productionClientEnv());
}

/** The repo `.env`'s client (`VITE_*`) values in production mode, baked into the client bundle at build. */
function productionClientEnv() {
	const lines = fs
		.readFileSync(path.join(REPO_ROOT, ".env"), "utf8")
		.split("\n")
		.filter(
			(line) =>
				line.startsWith("VITE_") &&
				!line.startsWith("VITE_PROD_MODE=") &&
				!line.startsWith("VITE_E2E_TEST_RUN="),
		);

	return [...lines, "VITE_PROD_MODE=true", ""].join("\n");
}

function build(app: AppName) {
	const env = { ...process.env };
	delete env.VITE_E2E_TEST_RUN;
	delete env.E2E_TARGET;
	env.VITE_CACHE_DIR = path.join(workDir(), `vite-cache-${app}`);
	env.NODE_ENV = "production";

	for (const [command, ...args] of BUILD_COMMANDS[app]) {
		execFileSync(command, args, {
			cwd: appDir(app),
			env,
			stdio: ["ignore", "ignore", "inherit"],
		});
	}
}
