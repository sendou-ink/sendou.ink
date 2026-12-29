// `pnpm run dev`: migrates db.sqlite3 (and seeds it when empty), then starts the dev server. What the server
// doesn't need to answer its first request runs next to it.
// Arguments are passed on to `vite dev`.

import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const DB_PATH = "db.sqlite3";
const PACKAGES = path.join(import.meta.dirname, "../node_modules");
const VITE = path.join(PACKAGES, "vite/bin/vite.js");
const VITE_NODE = path.join(PACKAGES, "vite-node/dist/cli.mjs");

async function main() {
	await runToEnd(["scripts/migrate.ts", "up"], { DB_PATH });

	if (isUnseeded()) {
		await runToEnd([VITE_NODE, "scripts/setup.ts"], { DB_PATH });
	} else {
		// opens no database: a second connection closing under the running server can orphan its WAL
		run([VITE_NODE, "scripts/setup-images.ts"]);
	}

	run(["scripts/generate-translation-usage.ts"]);

	const server = run([VITE, "dev", "--host", ...process.argv.slice(2)]);
	// Ctrl+C reaches the server by itself, this process only has to outlive it
	process.on("SIGINT", () => {});
	process.on("SIGTERM", () => server.kill("SIGTERM"));

	const [exitCode] = await once(server, "exit");
	process.exit(exitCode ?? 0);
}

/** The fake player pool is inserted by a migration, so it is there before seeding. */
function isUnseeded() {
	const database = new DatabaseSync(DB_PATH, { readOnly: true });
	const user = database
		.prepare(`select "id" from "User" where "isFakePlayer" = 0 limit 1`)
		.get();
	database.close();

	return !user;
}

function run(args: string[], env: Record<string, string> = {}): ChildProcess {
	return spawn(process.execPath, args, {
		stdio: "inherit",
		env: { ...process.env, ...env },
	});
}

async function runToEnd(...args: Parameters<typeof run>) {
	const [exitCode] = await once(run(...args), "exit");
	if (exitCode !== 0) process.exit(exitCode ?? 1);
}

await main();
