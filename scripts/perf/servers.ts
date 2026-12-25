/**
 * Starts what a comparison measures: a fresh migrated copy of `db-sandbox.sqlite3` per app (APFS clone,
 * so mutations on one app never show up in the other), both production servers with the probe preloaded,
 * and the compressing h2 proxy in front of them. Everything started here is stopped by `stopAll`.
 * `PERF_NODE_FLAGS_REACT` / `PERF_NODE_FLAGS_SOLID` add node flags to one app's server (e.g. GC tuning).
 */
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
	APPS,
	type AppName,
	appDir,
	dbPath,
	PORTS,
	REPO_ROOT,
	serverCommand,
	serverEnv,
	workDir,
} from "./workspace.ts";

const SANDBOX_DB = path.join(REPO_ROOT, "db-sandbox.sqlite3");
const children: ChildProcess[] = [];

/** Fresh copies of the sandbox database, each migrated with its app's own migrations: a later one may drop what React reads. */
export function prepareDatabases() {
	if (!fs.existsSync(SANDBOX_DB)) {
		throw new Error(
			`${SANDBOX_DB} missing: run pnpm run sandbox:reset (never copy db-snapshot.sqlite3 by hand)`,
		);
	}
	for (const app of APPS) {
		for (const suffix of ["", "-wal", "-shm"]) {
			fs.rmSync(`${dbPath(app)}${suffix}`, { force: true });
		}
		execFileSync("cp", ["-c", SANDBOX_DB, dbPath(app)]);
		execFileSync("node", ["scripts/migrate.ts", "up"], {
			cwd: appDir(app),
			env: { ...process.env, DB_PATH: dbPath(app) },
			stdio: "ignore",
		});
	}
}

/** Starts both servers and the proxy, resolving once every server answers `/health`. */
export async function startAll() {
	const logDir = path.join(workDir(), "logs");
	fs.mkdirSync(logDir, { recursive: true });

	for (const app of APPS) {
		const [entry, ...args] = serverCommand(app);
		const log = fs.openSync(path.join(logDir, `${app}.log`), "w");
		const child = spawn(
			"node",
			[
				...(process.env[`PERF_NODE_FLAGS_${app.toUpperCase()}`]?.split(" ") ??
					[]),
				"--expose-gc",
				"--import",
				path.join(REPO_ROOT, "scripts/perf/probe.ts"),
				entry,
				...args,
			],
			{ cwd: appDir(app), env: serverEnv(app), stdio: ["ignore", log, log] },
		);
		children.push(child);
	}

	const proxy = spawn(
		"node",
		[
			path.join(REPO_ROOT, "scripts/perf/proxy.ts"),
			path.join(workDir(), "cert"),
			...APPS.map((app) => `${PORTS[app].proxy}:${PORTS[app].server}`),
		],
		{ stdio: ["ignore", "pipe", "inherit"] },
	);
	children.push(proxy);
	await new Promise<void>((resolve) =>
		proxy.stdout!.once("data", () => resolve()),
	);

	for (const app of APPS) {
		await waitForHealth(app);
	}
}

export function stopAll() {
	for (const child of children) {
		child.kill("SIGTERM");
	}
	children.length = 0;
}

/** Direct (unproxied) origin of an app's server. */
export function serverOrigin(app: AppName) {
	return `http://127.0.0.1:${PORTS[app].server}`;
}

/** Origin of the compressing h2 proxy in front of an app, for browsers. */
export function proxyOrigin(app: AppName) {
	return `https://localhost:${PORTS[app].proxy}`;
}

export interface ProbeStats {
	cpuUs: number;
	gcCount: number;
	gcMs: number;
	heapUsed: number;
	rss: number;
}

export async function probe(
	app: AppName,
	probePath: "stats",
): Promise<ProbeStats>;
export async function probe(app: AppName, probePath: string): Promise<unknown>;
export async function probe(app: AppName, probePath: string) {
	const response = await fetch(
		`http://127.0.0.1:${PORTS[app].probe}/${probePath}`,
	);
	if (!response.ok) throw new Error(await response.text());

	return response.json();
}

async function waitForHealth(app: AppName) {
	const deadline = Date.now() + 120_000;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(`${serverOrigin(app)}/health`);
			if (response.ok) return;
		} catch {}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	throw new Error(
		`${app} server did not become healthy, see ${path.join(workDir(), "logs", `${app}.log`)}`,
	);
}
