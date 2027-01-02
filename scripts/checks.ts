/** biome-ignore-all lint/suspicious/noConsole: CLI script output */

// `pnpm run checks`: runs the steps that write files one by one, then every read-only check at
// once (the type check, the slowest of them, already next to the writing steps). A check's output
// is held back and only printed when it fails.
// The slowest checks are left for `pnpm run checks:push` (`--push`), which writes no tracked file,
// and `pnpm run checks:all` (`--all`) runs both sets

import { type ChildProcess, spawn } from "node:child_process";
import { styleText } from "node:util";

/** Run in order before the checks, they rewrite files the checks read. */
const WRITING_STEPS: Check[] = [
	// the GritQL plugins fix nothing and take most of the lint time, they run with the checks
	{
		name: "biome",
		command: "biome check --error-on-warnings --write --skip=plugin .",
	},
	{
		name: "translation jsons",
		command: "node scripts/check-translation-jsons.ts",
	},
];

const UNIT_TESTS: Check = {
	name: "unit tests",
	command: "pnpm run test:unit",
};

const TYPECHECK: Check = { name: "typecheck", command: "pnpm run typecheck" };

/** Run in parallel, none of them writes a file another one reads. */
const CHECKS: Check[] = [
	{ name: "knip", command: "pnpm run knip" },
	{ name: "biome plugins", command: "node scripts/check-biome-plugins.ts" },
	{
		name: "translations & css",
		command: [
			"pnpm run check-plural-collapse",
			"pnpm run check-translation-sync",
			"pnpm run check-unused-translations",
			"pnpm run check-css-vars",
			"pnpm run check-css-rules",
			"pnpm run check-global-classes",
		].join(" && "),
	},
];

/** The whole lint at once: with some rules skipped Biome doesn't report suppressions that have no effect. */
const FULL_LINT: Check = {
	name: "biome (full)",
	command: "pnpm run biome:check",
};

const BROWSER_TESTS: Check = {
	name: "browser tests",
	command: "pnpm run test:browser",
};

/** Type checks the whole app a second time, too much next to the type check itself. */
const FALSY_ZERO_IDS: Check = {
	name: "falsy zero ids",
	command: "pnpm run check-falsy-zero-ids",
};

/** Goes by type like the check above. */
const TEMPORAL_COMPARISONS: Check = {
	name: "temporal comparisons",
	command: "pnpm run check-temporal-comparisons",
};

const DOCS_SITE: Check = {
	name: "docs site",
	// the build generates the content types the docs type check reads
	command: "pnpm run docs:build && tsc --noEmit -p docs/site",
};

const MODES: Record<
	Mode,
	{ steps: Check[]; hasTypecheck: boolean; checks: Check[] }
> = {
	often: {
		steps: WRITING_STEPS,
		hasTypecheck: true,
		checks: [UNIT_TESTS, ...CHECKS],
	},
	push: {
		steps: [],
		hasTypecheck: false,
		checks: [
			FULL_LINT,
			BROWSER_TESTS,
			DOCS_SITE,
			FALSY_ZERO_IDS,
			TEMPORAL_COMPARISONS,
		],
	},
	all: {
		steps: WRITING_STEPS,
		hasTypecheck: true,
		checks: [
			// one Vitest run shares its workers between the projects, two would each start a full set
			{ name: "unit & browser tests", command: "pnpm run test:unit:browser" },
			...CHECKS,
			FULL_LINT,
			DOCS_SITE,
			FALSY_ZERO_IDS,
			TEMPORAL_COMPARISONS,
		],
	},
};

/** Biome's summary line when its `--write` changed something. */
const FIXED_FILES_REGEX = /Fixed \d+ files?/;

type Mode = "often" | "push" | "all";

interface Check {
	name: string;
	command: string;
}

interface CheckResult extends Check {
	ok: boolean;
	output: string;
	duration: string;
}

const running = new Set<ChildProcess>();
const startedAt = performance.now();
const { steps, hasTypecheck, checks } = MODES[modeFromArgs()];

const earlyTypecheck = hasTypecheck ? execute(TYPECHECK) : null;

for (const signal of ["SIGINT", "SIGTERM"] as const) {
	process.on(signal, () => {
		stopRunningChecks();
		process.exit(1);
	});
}

const written = await runInOrder(steps);
const prepared = written;
const failedStep = prepared.find((result) => !result.ok);
if (failedStep) {
	printFailure(failedStep);
	stopRunningChecks();
	process.exit(1);
}

const results = (
	await Promise.all([typecheckResult(), ...checks.map(run)])
).filter((result) => result !== null);
const failed = results.filter((result) => !result.ok);

for (const result of failed) {
	printFailure(result);
}

console.log(
	failed.length === 0
		? styleText("green", `All checks passed in ${seconds(startedAt)}`)
		: styleText(
				"red",
				`${failed.length} of ${results.length + prepared.length} checks failed: ${failed.map((result) => result.name).join(", ")}`,
			),
);
process.exit(failed.length === 0 ? 0 : 1);

function modeFromArgs(): Mode {
	if (process.argv.includes("--all")) return "all";
	if (process.argv.includes("--push")) return "push";

	return "often";
}

/**
 * The type check started while the writing steps ran, so a failure of it can come from a file
 * read halfway through a fix: then it runs again.
 */
async function typecheckResult() {
	const early = await earlyTypecheck;
	if (!early) return null;

	const hasFixedFiles = written.some((step) =>
		FIXED_FILES_REGEX.test(step.output),
	);

	return !early.ok && hasFixedFiles ? run(TYPECHECK) : logged(early);
}

async function runInOrder(writingSteps: Check[]) {
	const stepResults: CheckResult[] = [];
	for (const step of writingSteps) {
		const result = await run(step);
		stepResults.push(result);
		if (!result.ok) break;
	}

	return stepResults;
}

async function run(check: Check) {
	return logged(await execute(check));
}

function execute(check: Check): Promise<CheckResult> {
	const checkStartedAt = performance.now();
	const child = spawn(check.command, {
		shell: true,
		// its own process group, so that stopping it reaches the processes the shell started
		detached: true,
		env: { ...process.env, FORCE_COLOR: "1" },
		stdio: ["ignore", "pipe", "pipe"],
	});
	running.add(child);

	let output = "";
	child.stdout.on("data", (chunk) => {
		output += chunk;
	});
	child.stderr.on("data", (chunk) => {
		output += chunk;
	});

	return new Promise((resolve) => {
		child.on("close", (code) => {
			running.delete(child);
			resolve({
				...check,
				ok: code === 0,
				output,
				duration: seconds(checkStartedAt),
			});
		});
	});
}

function logged(result: CheckResult) {
	console.log(
		`${result.ok ? styleText("green", "✓") : styleText("red", "✗")} ${result.name} ${styleText("dim", result.duration)}`,
	);

	return result;
}

function stopRunningChecks() {
	for (const child of running) {
		// SIGKILL, the native tsc carries on after a SIGTERM
		if (child.pid) process.kill(-child.pid, "SIGKILL");
	}
}

function printFailure(result: CheckResult) {
	console.log(
		`\n${styleText(["red", "bold"], `── ${result.name} failed (${result.command}) ──`)}\n`,
	);
	console.log(result.output.trimEnd());
	console.log();
}

function seconds(since: number) {
	return `${((performance.now() - since) / 1000).toFixed(1)}s`;
}
