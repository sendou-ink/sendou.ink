/**
 * Diagnostics sweep of the Solid dev build (plan 6.5): loads each URL as each viewer at each viewport, waits
 * for hydration and collects the console. Fails on any Solid diagnostic (`[CODE] …`), hydration message,
 * console error, uncaught page error, 5xx document or document with an empty (doctype-only) body. Only dev builds print diagnostics, so point it at `pnpm run dev:solid`.
 *
 * node scripts/migration/diagnostics.ts --base=http://localhost:5174 \
 *   [--viewers=anon,admin] [--viewports=desktop,mobile] /builds /u/sendou ...
 *
 * `admin` logs in as user 274 through `/dev/log-in-as`, `user:<id>` as any user.
 */
import {
	type Browser,
	chromium,
	type Page,
	type Response,
} from "@playwright/test";

const ADMIN_ID = 274;
const VIEWPORTS = {
	desktop: { width: 1440, height: 900 },
	mobile: { width: 390, height: 844 },
} as const;
const PROBLEM_TYPE = /^\[(error|pageerror|warning)\]/;
const SOLID_DIAGNOSTIC = /\[[A-Z][A-Z0-9_]{3,}\]/;
const HYDRATION = /hydrat/i;
/** Third-party warnings the React build logs as well, not something the port caused. */
const KNOWN_THIRD_PARTY_WARNINGS = [
	/Konva warning: The stage has \d+ layers/,
	/An iframe which has both allow-scripts and allow-same-origin for its sandbox attribute can escape its sandboxing/,
	/GPU stall due to ReadPixels/,
	/was preloaded using link preload but not used within a few seconds/,
	/\[\.WebGL-[0-9a-fx]+\]/,
];
const IGNORED = [
	...KNOWN_THIRD_PARTY_WARNINGS,
	/Download the React DevTools/,
	/\[vite\]/,
	/Failed to load resource: the server responded with a status of 404 .*\/(cdn|img|static-assets)\//,
	/net::ERR_/,
];

const args = parseArgs(process.argv.slice(2));
const browser = await chromium.launch();
let failures = 0;

for (const viewer of args.viewers) {
	for (const viewport of args.viewports) {
		for (const url of args.urls) {
			const problems = await sweep(browser, url, viewer, viewport);
			const name = `${viewer} ${viewport} ${url}`;
			if (problems.length === 0) {
				// biome-ignore lint/suspicious/noConsole: CLI output
				console.log(`OK   ${name}`);
				continue;
			}
			failures++;
			// biome-ignore lint/suspicious/noConsole: CLI output
			console.log(
				`FAIL ${name}\n${problems.map((p) => `     ${p}`).join("\n")}`,
			);
		}
	}
}

await browser.close();
process.exit(failures > 0 ? 1 : 0);

async function sweep(
	chromiumBrowser: Browser,
	url: string,
	viewer: string,
	viewport: keyof typeof VIEWPORTS,
) {
	const context = await chromiumBrowser.newContext({
		viewport: VIEWPORTS[viewport],
		timezoneId: "Europe/Helsinki",
		locale: "en-US",
	});
	const page = await context.newPage();
	const lines: string[] = [];
	page.on("console", (message) => {
		const text = message.text();
		lines.push(
			`[${message.type()}] ${text}${message.location().url ? ` (${message.location().url}:${message.location().lineNumber})` : ""}`,
		);
	});
	page.on("pageerror", (error) =>
		lines.push(`[pageerror] ${error.message}\n${error.stack ?? ""}`),
	);

	const userId =
		viewer === "admin" ? ADMIN_ID : viewer.match(/^user:(\d+)$/)?.[1];
	const target = userId
		? `${args.base}/dev/log-in-as?userId=${userId}&returnTo=${encodeURIComponent(url)}`
		: `${args.base}${url}`;

	try {
		const response = await page.goto(target, { timeout: 60_000 });
		lines.push(...(await documentProblems(response)));
		await waitForHydration(page);
		if (lines.some((line) => line.includes("Outdated Optimize Dep"))) {
			lines.length = 0;
			await page.reload();
			await waitForHydration(page);
		}
		await page.waitForTimeout(args.settleMs);
	} catch (error) {
		lines.push(`[pageerror] navigation failed: ${error}`);
	}
	await context.close();

	return lines.filter(
		(line) => isProblem(line) && !IGNORED.some((re) => re.test(line)),
	);
}

/** A console error/warning or page error, a Solid diagnostic (`[CODE] …`, uppercase) in any message, or a hydration message. */
function isProblem(line: string) {
	return (
		PROBLEM_TYPE.test(line) ||
		SOLID_DIAGNOSTIC.test(line) ||
		HYDRATION.test(line)
	);
}

async function documentProblems(response: Response | null) {
	if (!response) return ["[error] no document response"];

	const problems: string[] = [];
	if (response.status() >= 500) {
		problems.push(`[error] document responded with ${response.status()}`);
	}
	const body = await response.text().catch(() => null);
	if (body !== null && body.replace(/<!DOCTYPE html>/i, "").trim() === "") {
		problems.push("[error] document body is empty (doctype only)");
	}

	return problems;
}

async function waitForHydration(page: Page) {
	await page.waitForLoadState("networkidle", { timeout: 60_000 });
	await page
		.waitForFunction(
			() =>
				document.documentElement.hasAttribute("data-hydrated") ||
				(window as unknown as { _$HY?: { done?: boolean } })._$HY?.done,
			undefined,
			{ timeout: 15_000 },
		)
		.catch(() => {});
}

function parseArgs(argv: string[]) {
	const options: Record<string, string> = {};
	const urls: string[] = [];
	for (const arg of argv) {
		const match = arg.match(/^--([^=]+)=(.*)$/);
		if (match) options[match[1]] = match[2];
		else urls.push(arg);
	}

	return {
		base: options.base ?? "http://localhost:5174",
		viewers: (options.viewers ?? "anon,admin").split(","),
		viewports: (options.viewports ?? "desktop,mobile").split(",") as Array<
			keyof typeof VIEWPORTS
		>,
		settleMs: Number(options.settle ?? 1000),
		urls: urls.length > 0 ? urls : ["/"],
	};
}
