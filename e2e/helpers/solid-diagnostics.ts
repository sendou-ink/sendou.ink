/**
 * Solid's development diagnostics riding along with the e2e suite: with `E2E_DIAGNOSTICS=true`
 * (`pnpm run test:e2e:diagnostics`) the app is built with Solid's development builds, which report reactivity
 * defects and hydration problems on the browser's console and the server's output. One fails the test it showed
 * in, except the server's contained render errors, which every redirect of a page causes: they are counted by
 * source location into `test-results/solid-diagnostics/summary.md`. The performance and
 * responsiveness heuristics (`UNSTABLE_MEMO_OUTPUT`, `SILENT_HOLD`…) are not part of this: they need the
 * attribution engine, which the dev server's `/__solid/diagnostics` endpoint turns on. What each code means and
 * its repair: `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`.
 */

import fs from "node:fs";
import path from "node:path";
import {
	type BrowserContext,
	type ConsoleMessage,
	expect,
	type TestInfo,
} from "@playwright/test";

export const WITH_DIAGNOSTICS = process.env.E2E_DIAGNOSTICS === "true";

const OUTPUT_DIR = path.join("test-results", "solid-diagnostics");
const SUMMARY_PATH = path.join(OUTPUT_DIR, "summary.md");

/** A query that redirects resolves to `undefined` on the server, and the page reading it is rendered and thrown away. */
const REPORT_ONLY_CODES = new Set([
	"SSR_RENDER_ERROR_CONTAINED",
	"HEAD_TAG_INVALID",
]);

const DIAGNOSTIC = /^\[([A-Z][A-Z_]+)\] /;
/** The pointers to a code's documentation, printed once per code after its first finding or on their own. */
const FOOTER =
	/(^|\n)\[[A-Z_]+\] (what it means and how to fix it|agent repair guide|deeper evidence):[\s\S]*$/;
const HYDRATION_WARNING = /hydrat/i;
/** The owner path and source location Solid prints below a finding. */
const FINDING_LOCATION_LINE = /^ {2}(in|at) /;

interface Finding {
	code: string;
	/** The finding as printed, with the owner path and source location Solid adds. */
	text: string;
	side: "browser" | "server";
}

interface RecordedFinding extends Finding {
	test: string;
}

export type DiagnosticsRecorder = ReturnType<typeof recordDiagnostics>;

/** Collects the diagnostics of one test, `null` on a run without them. */
export function recordDiagnostics(testInfo: TestInfo, serverLogPath: string) {
	if (!WITH_DIAGNOSTICS) return null;

	const findings: Finding[] = [];
	const serverLogSizeAtStart = fileSize(serverLogPath);

	const onConsole = (message: ConsoleMessage) => {
		if (message.type() !== "warning" && message.type() !== "error") return;

		const finding =
			findingOf(message.text(), "browser") ??
			(HYDRATION_WARNING.test(message.text())
				? { code: "HYDRATION", text: message.text(), side: "browser" as const }
				: null);
		if (!finding) return;

		const pageUrl = message.page()?.url();
		findings.push({
			...finding,
			text: pageUrl ? `${finding.text}\n  on ${pathOf(pageUrl)}` : finding.text,
		});
	};

	return {
		watch: (context: BrowserContext) => context.on("console", onConsole),
		/** Fails the test on a defect and files the rest for the summary, once every page of the test is closed. */
		finish: () => {
			findings.push(...serverFindings(serverLogPath, serverLogSizeAtStart));

			const title = testInfo.titlePath.join(" › ");
			const reportOnly = findings.filter((finding) =>
				REPORT_ONLY_CODES.has(finding.code),
			);
			if (reportOnly.length > 0) {
				fs.mkdirSync(OUTPUT_DIR, { recursive: true });
				fs.appendFileSync(
					path.join(OUTPUT_DIR, `worker-${testInfo.parallelIndex}.jsonl`),
					reportOnly
						.map((finding) =>
							JSON.stringify({
								...finding,
								test: title,
							} satisfies RecordedFinding),
						)
						.join("\n")
						.concat("\n"),
				);
			}

			expect(
				findings
					.filter((finding) => !REPORT_ONLY_CODES.has(finding.code))
					.map((finding) => finding.text),
				"Solid diagnostics (node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md)",
			).toEqual([]);
		},
	};
}

/** Folds what the tests filed into `summary.md` and prints where it is, after the last test of a run with diagnostics. */
export function writeDiagnosticsSummary() {
	if (!WITH_DIAGNOSTICS) return;

	const recorded = fs.existsSync(OUTPUT_DIR)
		? fs
				.readdirSync(OUTPUT_DIR)
				.filter((fileName) => fileName.endsWith(".jsonl"))
				.flatMap((fileName) =>
					fs
						.readFileSync(path.join(OUTPUT_DIR, fileName), "utf8")
						.split("\n")
						.filter(Boolean)
						.map((line) => JSON.parse(line) as RecordedFinding),
				)
		: [];

	const byCode = Map.groupBy(recorded, (finding) => finding.code);
	const codes = [...byCode.entries()].sort(
		([, a], [, b]) => b.length - a.length,
	);

	const lines = [
		"# Solid diagnostics of the e2e run",
		"",
		"The server's contained render errors, which don't fail a test: a page whose query redirected or answered not found is expected here, any other page is worth a look.",
		"",
		"| Code | Findings | Tests |",
		"| --- | --- | --- |",
		...codes.map(
			([code, findings]) =>
				`| ${code} | ${findings.length} | ${new Set(findings.map((finding) => finding.test)).size} |`,
		),
	];
	for (const [code, findings] of codes) {
		lines.push("", `## ${code}`, "");

		const bySubject = [
			...Map.groupBy(findings, (finding) => subjectOf(finding.text)).entries(),
		].sort(([, a], [, b]) => b.length - a.length);
		for (const [subject, ofSubject] of bySubject) {
			const tests = new Set(ofSubject.map((finding) => finding.test));
			lines.push(
				`- ${ofSubject.length}× in ${tests.size} tests, ${subject}`,
				`  - e.g. ${[...tests][0]}`,
			);
		}
	}

	fs.mkdirSync(OUTPUT_DIR, { recursive: true });
	fs.writeFileSync(SUMMARY_PATH, `${lines.join("\n")}\n`);

	// biome-ignore lint/suspicious/noConsole: CLI script output
	console.log(
		`\nContained server render errors, which don't fail a test: ${recorded.length}, see ${SUMMARY_PATH}`,
	);
}

function findingOf(text: string, side: Finding["side"]): Finding | null {
	const finding = text.replace(FOOTER, "");
	const code = DIAGNOSTIC.exec(finding)?.[1];

	return code ? { code, text: finding, side } : null;
}

function serverFindings(logPath: string, sizeAtStart: number) {
	if (!fs.existsSync(logPath)) return [];

	const findings: Finding[] = [];
	const lines = fs
		.readFileSync(logPath)
		.subarray(sizeAtStart)
		.toString()
		.split("\n");
	for (const line of lines) {
		const finding = findingOf(line, "server");
		const previous = findings.at(-1);
		if (finding) {
			findings.push(finding);
		} else if (previous && FINDING_LOCATION_LINE.test(line)) {
			previous.text += `\n${line}`;
		}
	}

	return findings;
}

/** Where a finding is: the source location Solid printed, else its message without the numbers that vary. */
function subjectOf(text: string) {
	const [message, ...locationLines] = text.split("\n");
	const location = locationLines
		.find((line) => line.trimStart().startsWith("at "))
		?.trim()
		.replace(/^at https?:\/\/[^/]+/, "at ")
		.replace(/node_modules\/\.pnpm\/[^/]+\//, "");

	const scope = /^\[[A-Z_]+\] ((?:\S+ )?"[^"]+")/.exec(message)?.[1];
	if (scope && location) return `${scope} ${location}`;

	return (location ?? message.replace(/\d+(\.\d+)?/g, "N")).slice(0, 200);
}

function pathOf(url: string) {
	const { pathname, search } = new URL(url);

	return `${pathname}${search}`;
}

function fileSize(filePath: string) {
	return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
}
