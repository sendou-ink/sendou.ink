/**
 * Type checks the Solid build (`tsconfig.solid.json`). Its program also reaches React files through
 * type-only imports (loaders type-import components); those are checked by the main `tsconfig.json`.
 * Reported are the diagnostics of Solid-owned files and of every file the Solid build loads at runtime,
 * found by following value imports from the Solid entries with twin resolution (`X.solid.tsx` wins).
 * A React file in that graph gets the twins' APIs (accessors), so its errors are real. A React package
 * imported from client code (not behind a `.server.` module or a `"use server"` remote) is reported too.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ENTRIES = [
	"app/App.solid.tsx",
	"app/Document.solid.tsx",
	"app/middleware.server.solid.ts",
	"app/server-setup.server.solid.ts",
	"app/client-setup.solid.ts",
	"app/server-render-setup.server.solid.tsx",
	"app/glue/server-functions-setup.server.solid.ts",
	"app/routes.solid.ts",
];
const RESOLVE_SUFFIXES = [
	".solid.tsx",
	".solid.ts",
	".ts",
	".tsx",
	"/index.solid.tsx",
	"/index.solid.ts",
	"/index.ts",
	"/index.tsx",
	"",
];
const REACT_PACKAGE =
	/^(react|react-dom|react-router|react-aria|react-aria-components|react-i18next|@react-[^/]+|@daily-co\/daily-react|qrcode\.react|swr)(\/|$)/;

const SOLID_OWNED =
	/^(app\/glue\/|app\/routes\.solid\.ts|[^(]*\.solid\.tsx?\(|[^(]*\.remote\.ts\(|app\/root-loader\.server\.ts)/;

const { runtimeFiles, reactLeaks } = solidRuntimeGraph();

const result = spawnSync(
	"npx",
	["tsc", "--noEmit", "--pretty", "false", "-p", "tsconfig.solid.json"],
	{ encoding: "utf8" },
);

const errors = result.stdout
	.split("\n")
	.reduce<string[][]>((groups, line) => {
		if (/^\S.*error TS\d+/.test(line)) groups.push([line]);
		else if (groups.length > 0 && line.trim()) groups.at(-1)?.push(line);
		return groups;
	}, [])
	.filter(
		([first]) =>
			SOLID_OWNED.test(first) || runtimeFiles.has(first.split("(")[0]),
	);

for (const error of errors) {
	// biome-ignore lint/suspicious/noConsole: CLI script output
	console.error(error.join("\n"));
}
for (const leak of reactLeaks) {
	// biome-ignore lint/suspicious/noConsole: CLI script output
	console.error(`${leak}: React package in the Solid build`);
}

process.exit(errors.length > 0 || reactLeaks.length > 0 ? 1 : 0);

function solidRuntimeGraph() {
	const files = new Set<string>();
	const clientFiles = new Set<string>();
	const leaks: string[] = [];
	const stack = ENTRIES.map((entry) => ({
		file: path.join(ROOT, entry),
		client: !entry.includes(".server."),
	}));

	while (stack.length > 0) {
		const { file, client } = stack.pop()!;
		const relative = path.relative(ROOT, file);
		const isClient = client && !isServerBoundary(relative);
		if (files.has(relative) && (!isClient || clientFiles.has(relative))) {
			continue;
		}
		files.add(relative);
		if (isClient) clientFiles.add(relative);

		for (const specifier of valueImports(fs.readFileSync(file, "utf8"))) {
			if (REACT_PACKAGE.test(specifier)) {
				if (isClient) leaks.push(`${relative} imports ${specifier}`);
				continue;
			}
			const resolved = resolveImport(file, specifier);
			if (resolved && /\.tsx?$/.test(resolved)) {
				stack.push({ file: resolved, client: isClient });
			}
		}
	}

	return { runtimeFiles: files, reactLeaks: leaks };
}

function isServerBoundary(file: string) {
	return file.includes(".server.") || file.endsWith(".remote.ts");
}

function valueImports(source: string) {
	const specifiers: string[] = [];
	const importRegex =
		/(?:^|[\s;])(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g;
	for (const match of source.matchAll(importRegex)) {
		if (match[1]) continue;
		specifiers.push(match[2] ?? match[3]);
	}

	return specifiers;
}

function resolveImport(from: string, specifier: string) {
	const clean = specifier.replace(/\?.*$/, "");
	let base: string;
	if (clean.startsWith("~/")) base = path.join(ROOT, "app", clean.slice(2));
	else if (clean.startsWith("."))
		base = path.resolve(path.dirname(from), clean);
	else return null;

	for (const suffix of RESOLVE_SUFFIXES) {
		const candidate = base + suffix;
		if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
			return candidate;
		}
	}

	return null;
}
