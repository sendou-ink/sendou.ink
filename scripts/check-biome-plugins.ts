/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// runs the GritQL plugins of biome-plugins/ for `pnpm run checks`, over the files that changed since
// they last passed. The plugins are most of Biome's lint time, and what one finds in a file depends
// only on that file, its path, biome.json and the plugins themselves, so a file that passed is
// skipped until any of those change. `pnpm run biome:check` (CI) always lints everything

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = path.join(import.meta.dirname, "..");
const CACHE_FILE = path.join(
	ROOT_DIR,
	"node_modules/.cache/checks/biome-plugins.json",
);
const PLUGINS_DIR = "biome-plugins";
const PLUGIN_LANGUAGE = "language js";
/** What a `language js` plugin can run on, script blocks of component files included. */
const LINTED_FILE_REGEX = /\.([cm]?[jt]sx?|astro|vue|svelte)$/;
/** With more files than this to lint, Biome walks the repo itself instead of taking them as arguments. */
const MAX_FILE_ARGUMENTS = 500;

interface Cache {
	/** What the plugins and their configuration were when the files passed. */
	setup: string;
	/** File path -> the version of the file that passed. */
	passed: Record<string, string>;
}

const setup = setupHash();
const cache = readCache(setup);
const versions = fileVersions();
const pending = [...versions.keys()].filter(
	(file) => cache.passed[file] !== versions.get(file),
);

if (pending.length > 0) {
	const { status } = spawnSync(
		process.execPath,
		[
			// the launcher itself, the node_modules/.bin shim is a .cmd on Windows that spawnSync can't run
			path.join(ROOT_DIR, "node_modules/@biomejs/biome/bin/biome"),
			"lint",
			"--error-on-warnings",
			"--only=plugin",
			"--no-errors-on-unmatched",
			...(pending.length > MAX_FILE_ARGUMENTS ? ["."] : pending),
		],
		{ cwd: ROOT_DIR, stdio: "inherit" },
	);
	if (status !== 0) process.exit(status ?? 1);
}

writeCache({ setup, passed: Object.fromEntries(versions) });
console.info(
	`Biome plugins passed, ${pending.length} of ${versions.size} files needed linting`,
);

/** Fingerprint of everything besides a file itself that decides what the plugins report in it. */
function setupHash() {
	const hash = createHash("sha1");
	hash.update(
		fs.readFileSync(
			path.join(ROOT_DIR, "node_modules/@biomejs/biome/package.json"),
		),
	);
	hash.update(fs.readFileSync(path.join(ROOT_DIR, "biome.json")));

	for (const name of fs.readdirSync(path.join(ROOT_DIR, PLUGINS_DIR))) {
		const source = fs.readFileSync(path.join(ROOT_DIR, PLUGINS_DIR, name));
		if (!source.toString().startsWith(PLUGIN_LANGUAGE)) {
			throw new Error(
				`${name} is not a "${PLUGIN_LANGUAGE}" plugin: teach ${path.basename(import.meta.filename)} which files it runs on`,
			);
		}

		hash.update(name);
		hash.update(source);
	}

	return hash.digest("hex");
}

/** Every file the plugins run on with a version that changes when its contents do. */
function fileVersions() {
	const changed = new Set(gitFiles(["--modified", "--others"]));
	const deleted = new Set(gitFiles(["--deleted"]));
	const versionByFile = new Map<string, string>();

	// the index already has the hash of every tracked file that is unchanged in the working tree
	for (const entry of gitFiles(["--stage"])) {
		const [info, file] = entry.split("\t");
		if (changed.has(file) || deleted.has(file)) continue;

		versionByFile.set(file, info.split(" ")[1]);
	}

	for (const file of changed) {
		if (deleted.has(file)) continue;

		versionByFile.set(
			file,
			createHash("sha1")
				.update(fs.readFileSync(path.join(ROOT_DIR, file)))
				.digest("hex"),
		);
	}

	return new Map(
		[...versionByFile].filter(([file]) => LINTED_FILE_REGEX.test(file)),
	);
}

function gitFiles(flags: string[]) {
	return execFileSync(
		"git",
		["ls-files", "-z", "--exclude-standard", ...flags],
		{ cwd: ROOT_DIR, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 },
	)
		.split("\0")
		.filter(Boolean);
}

function readCache(currentSetup: string): Cache {
	try {
		const cached = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as Cache;
		if (cached.setup === currentSetup) return cached;
	} catch {
		// no cache yet
	}

	return { setup: currentSetup, passed: {} };
}

function writeCache(next: Cache) {
	fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
	// renamed into place so a run in another terminal never reads half a file
	const temporaryFile = `${CACHE_FILE}.${process.pid}`;
	fs.writeFileSync(temporaryFile, JSON.stringify(next));
	fs.renameSync(temporaryFile, CACHE_FILE);
}
