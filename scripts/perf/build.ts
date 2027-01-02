/**
 * Builds both apps for measurement, each in its own directory under the work dir: `solid` from a snapshot of
 * the working tree (uncommitted changes included) with the repo's `node_modules` linked, `react` from the
 * last commit of the React app (`REACT_REF`) exported from git with its dependencies installed there (they
 * are no longer the repo's). Then writes a production `.env` and runs the app's production build. The
 * repo's own `dist/` (the e2e build) is never touched.
 *
 * node scripts/perf/build.ts [--only=react|solid]
 *
 * The build is never an e2e build: `VITE_E2E_TEST_RUN` is removed from the environment.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
	APPS,
	type AppName,
	appDir,
	REACT_REF,
	REPO_ROOT,
	workDir,
} from "./workspace.ts";

const SNAPSHOT_ITEMS = [
	"app",
	"public",
	"locales",
	"changelog",
	"migrations",
	"patches",
	"types",
	"scripts",
	"package.json",
	"tsconfig.json",
	"vite.config.ts",
	"vite-css-plugins.ts",
	"vite-file-routes.ts",
	"vite-i18n-plugin.ts",
	"vite-temporal-polyfill-plugin.ts",
];
/** What the React app's build needs of its commit, besides `SNAPSHOT_ITEMS`. */
const REACT_EXTRA_ITEMS = [
	"content",
	"pnpm-lock.yaml",
	"pnpm-workspace.yaml",
	"tsconfig.solid.json",
	"vite.solid.config.ts",
];
const SNAPSHOT_EXCLUDES = [
	"app/features/scanner/tests/fixtures",
	"scripts/output",
	"scripts/badge",
	"scripts/dicts",
	"**/__screenshots__",
	"*.tmp.*",
];
/** The package.json `build` script of each app, run without pnpm (the working tree snapshot has no lockfile). */
const BUILD_COMMANDS: Record<AppName, string[][]> = {
	react: [
		["node", "scripts/generate-translation-usage.ts"],
		["node_modules/.bin/react-router", "build"],
	],
	solid: [
		["node", "scripts/generate-translation-usage.ts"],
		["node_modules/.bin/vite", "build"],
	],
};

const { values } = parseArgs({
	options: { only: { type: "string" } },
});
const apps = values.only ? [values.only as AppName] : [...APPS];

for (const app of apps) {
	const startedAt = performance.now();
	if (app === "react") exportReactCommit();
	else snapshot(app);
	fs.writeFileSync(path.join(appDir(app), ".env"), productionClientEnv());
	build(app);
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(
		`${app}: built in ${((performance.now() - startedAt) / 1000).toFixed(0)} s → ${appDir(app)}`,
	);
}

function snapshot(app: AppName) {
	const target = appDir(app);
	fs.mkdirSync(target, { recursive: true });
	execFileSync(
		"rsync",
		[
			"-a",
			// local files linked into public/ would dangle in the snapshot
			"--no-links",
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
}

/** The React app's commit, exported fresh (its `node_modules` kept between runs), with its own dependencies. */
function exportReactCommit() {
	const target = appDir("react");
	fs.mkdirSync(target, { recursive: true });
	for (const entry of fs.readdirSync(target)) {
		if (entry !== "node_modules") {
			fs.rmSync(path.join(target, entry), { recursive: true, force: true });
		}
	}

	const itemsOfCommit = new Set(
		execFileSync("git", ["ls-tree", "--name-only", REACT_REF], {
			cwd: REPO_ROOT,
			encoding: "utf8",
		}).split("\n"),
	);
	const items = [...SNAPSHOT_ITEMS, ...REACT_EXTRA_ITEMS].filter((item) =>
		itemsOfCommit.has(item),
	);
	const archive = execFileSync(
		"git",
		["archive", "--format=tar", REACT_REF, ...items],
		{ cwd: REPO_ROOT, maxBuffer: 1024 * 1024 * 1024 },
	);
	execFileSync("tar", ["-x", "-C", target], { input: archive });
	for (const pattern of SNAPSHOT_EXCLUDES.filter(
		(item) => !item.includes("*"),
	)) {
		fs.rmSync(path.join(target, pattern), { recursive: true, force: true });
	}

	execFileSync("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], {
		cwd: target,
		stdio: ["ignore", "ignore", "inherit"],
	});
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
