/**
 * Shared layout of the perf harness: where the source snapshot, builds and database copies live, which
 * ports the servers, their probes and the compressing proxies use, and the production environment both
 * servers run with. Every app gets the same treatment; only its source, build command and server entry differ.
 *
 * `solid` is the working tree (uncommitted changes included). `react` is the last commit with the React
 * app (`REACT_REF`, `PERF_REACT_REF` overrides), exported from git with its own `node_modules`.
 */
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../..",
);

export const APPS = ["react", "solid"] as const;
export type AppName = (typeof APPS)[number];

/** `PERF_PORT_BASE` moves every port, so two harness runs can share the machine. */
const PORT_BASE = Number(process.env.PERF_PORT_BASE ?? 54000);

/** Ports in base + 0–99 (54000–54099 by default): app servers, their probe side channels and the h2 proxies in front. */
export const PORTS: Record<
	AppName,
	{ server: number; probe: number; proxy: number }
> = {
	react: {
		server: PORT_BASE + 1,
		probe: PORT_BASE + 21,
		proxy: PORT_BASE + 11,
	},
	solid: {
		server: PORT_BASE + 2,
		probe: PORT_BASE + 22,
		proxy: PORT_BASE + 12,
	},
};

/** The commit of `main` the branch was last merged with, still the React Router app: the same features as the working tree. */
export const REACT_REF = process.env.PERF_REACT_REF ?? "2f948c59e";

/** Signs the minted session cookie; never a production secret. */
export const PERF_SESSION_SECRET = "perf-harness-session-secret-7d1c";

export const ADMIN_ID = 274;

/** Work directory (snapshot, builds, database copies, results); `PERF_WORK_DIR` overrides. */
export function workDir() {
	return process.env.PERF_WORK_DIR
		? path.resolve(process.env.PERF_WORK_DIR)
		: path.join(os.tmpdir(), "sendou-perf");
}

/** Source snapshot an app is built from and served out of (the server reads `content/`, `public/`… by cwd). */
export function appDir(app: AppName) {
	return path.join(workDir(), app);
}

export function dbPath(app: AppName) {
	return path.join(workDir(), `db-${app}.sqlite3`);
}

export function resultsDir() {
	return path.join(workDir(), "results");
}

/** The command that starts an app's production server, relative to its `appDir`. */
export function serverCommand(app: AppName): string[] {
	return app === "react"
		? ["./node_modules/@react-router/serve/bin.cjs", "./build/server/index.js"]
		: ["./dist/server/node.js"];
}

/** Node flags of each app's `start` script in package.json. `PERF_NODE_FLAGS_REACT` and `PERF_NODE_FLAGS_SOLID` override. */
export function serverNodeFlags(app: AppName): string[] {
	const override = process.env[`PERF_NODE_FLAGS_${app.toUpperCase()}`];
	if (override !== undefined) return override.split(" ").filter(Boolean);

	return app === "react"
		? []
		: ["--min-semi-space-size=64", "--max-semi-space-size=64"];
}

/** Production environment for both servers (prod config validation rejects the dev fallbacks). */
export function serverEnv(app: AppName): NodeJS.ProcessEnv {
	return {
		PATH: process.env.PATH,
		HOME: process.env.HOME,
		NODE_ENV: "production",
		PORT: String(PORTS[app].server),
		HOST: "127.0.0.1",
		DB_PATH: dbPath(app),
		SESSION_SECRET: PERF_SESSION_SECRET,
		LOHI_TOKEN: "perf-harness-lohi",
		DISCORD_CLIENT_ID: "x",
		DISCORD_CLIENT_SECRET: "x",
		STORAGE_END_POINT: "http://127.0.0.1:9",
		STORAGE_ACCESS_KEY: "x",
		STORAGE_SECRET: "x",
		STORAGE_REGION: "x",
		STORAGE_BUCKET: "x",
		PERF_PROBE_PORT: String(PORTS[app].probe),
	};
}
