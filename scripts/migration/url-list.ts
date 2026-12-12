/**
 * The case list of the parity and diagnostics sweeps: URLs given as arguments or read from a file
 * (`--urls=scripts/migration/urls.txt`), each crossed with the `--viewers` and `--viewports`. A file line is
 * `<url> [viewer …]`: the extra viewers (`user:<id>`, a participant of that page) run on top of `--viewers`.
 * `#` starts a comment. `--only=<regex>` keeps the cases whose `<viewer> <viewport> <url>` name matches.
 */
import fs from "node:fs";

export type Viewport = "desktop" | "mobile";

export interface SweepCase {
	url: string;
	viewer: string;
	viewport: Viewport;
}

/** Builds the sweep's cases from the parsed `--urls`, `--viewers`, `--viewports` and `--only` options and the positional URLs. */
export function sweepCases(args: {
	urlsFile: string | undefined;
	urls: string[];
	viewers: string[];
	viewports: Viewport[];
	only: string | undefined;
}): SweepCase[] {
	const entries = [
		...(args.urlsFile ? readUrlFile(args.urlsFile) : []),
		...args.urls.map((url) => ({ url, extraViewers: [] as string[] })),
	];
	const only = args.only ? new RegExp(args.only) : null;

	const cases: SweepCase[] = [];
	for (const entry of entries) {
		const viewers = [...new Set([...args.viewers, ...entry.extraViewers])];
		for (const viewer of viewers) {
			for (const viewport of args.viewports) {
				const sweepCase = { url: entry.url, viewer, viewport };
				if (only && !only.test(caseName(sweepCase))) continue;
				cases.push(sweepCase);
			}
		}
	}

	return cases;
}

/** `<viewer> <viewport> <url>`, the name a case is printed and filtered by. */
export function caseName(sweepCase: SweepCase) {
	return `${sweepCase.viewer} ${sweepCase.viewport} ${sweepCase.url}`;
}

/** Runs `fn` over `items` with at most `concurrency` calls in flight. */
export async function runPool<T>(
	items: T[],
	concurrency: number,
	fn: (item: T) => Promise<void>,
) {
	let next = 0;
	const worker = async () => {
		while (next < items.length) {
			const item = items[next++];
			await fn(item);
		}
	};
	await Promise.all(
		Array.from({ length: Math.max(1, concurrency) }, () => worker()),
	);
}

function readUrlFile(file: string) {
	return fs
		.readFileSync(file, "utf8")
		.split("\n")
		.map((line) => line.replace(/(^|\s)#.*$/, "").trim())
		.filter(Boolean)
		.map((line) => {
			const [url, ...extraViewers] = line.split(/\s+/);
			return { url, extraViewers };
		});
}
