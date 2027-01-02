/**
 * React vs Solid performance comparison (plan Phase 6): builds both apps from the working tree when asked,
 * serves them on fresh copies of the sandbox database, runs the measurement groups with interleaved A/B
 * rounds and prints one comparison table. Raw samples and the table go to `<work dir>/results/`.
 *
 * node scripts/perf/compare.ts [--build] [--attach] [--only=server,data,…] [--rounds-scale=1]
 *
 * Groups: server (CPU per document, latency), throughput, data (CPU per navigation's data requests),
 * mutations, load (critical JS, hydration, long tasks; unthrottled), load-slow (slow 4G + 4× CPU),
 * nav (click → paint, with and without hover preload), revalidate, interact, heap.
 * `--attach` measures servers already started by `serve.ts` instead of starting its own.
 *
 * A row fails the gate when Solid is more than 5 % worse than React and the difference is larger than
 * the noise (≈95 % interval of the difference of the medians, from the samples' spread).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { type Browser, chromium } from "@playwright/test";
import {
	type ClientConditions,
	captureNavigationRequests,
	measureHeapAfterNavigations,
	measureInteraction,
	measureLoad,
	measureMutation,
	measureNavigationChain,
	measureRevalidations,
} from "./client-metrics.ts";
import {
	CRITICAL_JS_PAGES,
	HEAP_LOOP,
	INTERACTIONS,
	LOAD_PAGES,
	MUTATIONS,
	NAVIGATION_CHAIN,
	REVALIDATION_PAGES,
	SERVER_PAGES,
	TOURNAMENT_TABS,
} from "./scenarios.ts";
import {
	documentRequest,
	measureCaseCpu,
	measureThroughput,
	median,
	type ReplayRequest,
} from "./server-metrics.ts";
import { prepareDatabases, startAll, stopAll } from "./servers.ts";
import { sessionCookieHeader } from "./session-cookie.ts";
import {
	ADMIN_ID,
	APPS,
	type AppName,
	REPO_ROOT,
	resultsDir,
} from "./workspace.ts";

const GROUPS = [
	"server",
	"throughput",
	"data",
	"mutations",
	"load",
	"load-slow",
	"nav",
	"revalidate",
	"interact",
	"heap",
] as const;
const GATE_PCT = 5;
const USER: ClientConditions = { cpu: 1, network: "none", viewer: ADMIN_ID };
const SLOW: ClientConditions = { cpu: 4, network: "slow4g", viewer: ADMIN_ID };

interface Row {
	area: string;
	metric: string;
	unit: string;
	/** `false` for metrics where more is better (throughput). */
	lowerIsBetter: boolean;
	samples: Record<AppName, number[]>;
	/** Rows that are context, not gated (counts that are expected to differ by design). */
	informational?: boolean;
}

const { values } = parseArgs({
	options: {
		build: { type: "boolean", default: false },
		attach: { type: "boolean", default: false },
		only: { type: "string" },
		"rounds-scale": { type: "string", default: "1" },
		label: { type: "string", default: "" },
	},
});
const groups = values.only
	? values.only.split(",")
	: (GROUPS as readonly string[]);
const scale = Number(values["rounds-scale"]);
const rounds = (base: number) => Math.max(2, Math.round(base * scale));
const rows: Row[] = [];
const notes: string[] = [];
const loadAverageAtStart = os.loadavg();

type GroupRunner = (browser: Browser) => Promise<void>;

const GROUP_RUNNERS: Record<(typeof GROUPS)[number], GroupRunner> = {
	async server() {
		for (const viewer of [null, ADMIN_ID]) {
			const cookie = viewer === null ? null : sessionCookieHeader(viewer);
			for (const url of SERVER_PAGES) {
				const cases = bothApps(() => [documentRequest(url, cookie)]);
				const result = await measureCaseCpu(cases, {
					rounds: rounds(10),
					perBlock: 15,
					warmup: 5,
				});
				const who = viewer === null ? "anon" : "user";
				rows.push({
					area: "server",
					metric: `doc CPU ${url} (${who})`,
					unit: "ms",
					lowerIsBetter: true,
					samples: pick(result, (r) => r.cpuSamples),
				});
				notes.push(
					`doc ${url} (${who}): status ${APPS.map((app) => result[app].statuses.join("/")).join(" vs ")}, wall p50 ${APPS.map((app) => result[app].wallMs.toFixed(1)).join(" vs ")} ms, bytes ${APPS.map((app) => result[app].bytes).join(" vs ")}`,
				);
				log(`  ${url} ${who} ${fmtPair(result, (r) => r.cpuMs)}`);
			}
		}
	},

	async throughput() {
		const cookie = sessionCookieHeader(ADMIN_ID);
		for (const url of ["/", "/u/sendou", "/to/4602/teams"]) {
			const samples = await measureThroughput(
				bothApps(() => [documentRequest(url, cookie)]),
				{ windows: rounds(4), windowMs: 3000, concurrency: 16 },
			);
			rows.push({
				area: "server",
				metric: `throughput ${url} (user, c=16)`,
				unit: "req/s",
				lowerIsBetter: false,
				samples,
			});
			log(
				`  ${url} ${APPS.map((app) => median(samples[app]).toFixed(0)).join(" vs ")}`,
			);
		}
	},

	async data(browserInstance) {
		for (const url of SERVER_PAGES) {
			const from = url === "/" ? "/leaderboards" : "/";
			const cases = {} as Record<AppName, ReplayRequest[]>;
			for (const app of APPS) {
				cases[app] = await captureNavigationRequests(
					browserInstance,
					app,
					from,
					url,
					USER,
				);
			}
			const result = await measureCaseCpu(cases, {
				rounds: rounds(10),
				perBlock: 15,
				warmup: 5,
			});
			rows.push({
				area: "server",
				metric: `nav data CPU → ${url}`,
				unit: "ms",
				lowerIsBetter: true,
				samples: pick(result, (r) => r.cpuSamples),
			});
			rows.push({
				area: "server",
				metric: `nav data requests → ${url}`,
				unit: "",
				lowerIsBetter: true,
				informational: true,
				samples: pick(result, (r) => [r.requests]),
			});
			notes.push(
				`nav data → ${url}: ${APPS.map((app) => `${app} [${cases[app].map((request) => `${request.method} ${request.url.split("?")[0]}`).join(", ")}] ${result[app].statuses.join("/")} ${result[app].bytes} B`).join(" | ")}`,
			);
			log(`  ${url} ${fmtPair(result, (r) => r.cpuMs)}`);
		}
	},

	async mutations(browserInstance) {
		for (const scenario of MUTATIONS) {
			const samples = emptySamples(3);
			for (const [index, url] of scenario.urls.entries()) {
				const order = index % 2 === 0 ? APPS : [...APPS].reverse();
				for (const app of order) {
					const result = await measureMutation(
						browserInstance,
						app,
						url,
						{ ...USER, viewer: scenario.viewer },
						(page) => scenario.act(page, index),
						scenario.prepare,
					);
					samples[0][app].push(result.requests.length);
					samples[1][app].push(result.serverCpuMs);
					samples[2][app].push(result.wallMs);
					if (index === 0) {
						notes.push(
							`mutation "${scenario.name}" ${app}: ${result.requests.join(", ")}`,
						);
					}
				}
			}
			for (const [i, metric] of ["requests", "server CPU", "wall"].entries()) {
				rows.push({
					area: "server",
					metric: `mutation ${metric}: ${scenario.name}`,
					unit: i === 0 ? "" : "ms",
					lowerIsBetter: true,
					samples: samples[i],
				});
			}
			log(`  ${scenario.name} done`);
		}
	},

	async load(browserInstance) {
		await measureLoads(browserInstance, USER, rounds(6), "unthrottled");
	},

	async "load-slow"(browserInstance) {
		await measureLoads(browserInstance, SLOW, rounds(4), "slow 4G + 4× CPU");
	},

	async nav(browserInstance) {
		for (const hoverPreload of [false, true]) {
			const label = hoverPreload ? "hover preload" : "no preload";
			const perStep = new Map<string, Record<AppName, number[]>>();
			const taskPerStep = new Map<string, Record<AppName, number[]>>();
			for (let round = 0; round < rounds(4); round++) {
				for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
					const results = await measureNavigationChain(
						browserInstance,
						app,
						NAVIGATION_CHAIN.start,
						NAVIGATION_CHAIN.steps,
						USER,
						{ hoverPreload },
					);
					results.forEach((result, i) => {
						const key = `${i + 1}. → ${result.href}`;
						addSample(perStep, key, app, result.clickToPaintMs);
						addSample(taskPerStep, key, app, result.taskMs);
					});
				}
			}
			for (const [key, samples] of perStep) {
				rows.push({
					area: "client",
					metric: `nav click→paint ${label} ${key}`,
					unit: "ms",
					lowerIsBetter: true,
					samples,
				});
				rows.push({
					area: "client",
					metric: `nav task time ${label} ${key}`,
					unit: "ms",
					lowerIsBetter: true,
					samples: taskPerStep.get(key)!,
				});
			}
		}
	},

	async revalidate(browserInstance) {
		for (const url of REVALIDATION_PAGES) {
			const samples = emptySamples(2);
			for (let round = 0; round < rounds(3); round++) {
				for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
					const results = await measureRevalidations(
						browserInstance,
						app,
						url,
						USER,
						3,
					);
					for (const result of results) {
						samples[0][app].push(result.taskMs);
						samples[1][app].push(result.dataBytes);
					}
				}
			}
			rows.push({
				area: "client",
				metric: `revalidation task time ${url}`,
				unit: "ms",
				lowerIsBetter: true,
				samples: samples[0],
			});
			rows.push({
				area: "client",
				metric: `revalidation transfer ${url}`,
				unit: "B",
				lowerIsBetter: true,
				informational: true,
				samples: samples[1],
			});
		}
	},

	async interact(browserInstance) {
		for (const scenario of INTERACTIONS) {
			for (const conditions of [USER, { ...USER, cpu: 4 }]) {
				const samples = emptySamples(2);
				for (let round = 0; round < rounds(5); round++) {
					for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
						const result = await measureInteraction(
							browserInstance,
							app,
							scenario.url,
							conditions,
							scenario.act,
							scenario.prepare,
						);
						samples[0][app].push(result.maxEventMs);
						samples[1][app].push(result.taskMs);
					}
				}
				const cpu = conditions.cpu > 1 ? ` ${conditions.cpu}× CPU` : "";
				rows.push({
					area: "client",
					metric: `interaction longest event: ${scenario.name}${cpu}`,
					unit: "ms",
					lowerIsBetter: true,
					samples: samples[0],
				});
				rows.push({
					area: "client",
					metric: `interaction task time: ${scenario.name}${cpu}`,
					unit: "ms",
					lowerIsBetter: true,
					samples: samples[1],
				});
			}
		}

		const perStep = new Map<string, Record<AppName, number[]>>();
		for (let round = 0; round < rounds(4); round++) {
			for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
				const results = await measureNavigationChain(
					browserInstance,
					app,
					TOURNAMENT_TABS.start,
					TOURNAMENT_TABS.steps,
					{ ...USER, cpu: 4 },
					{ hoverPreload: false },
				);
				for (const result of results) {
					addSample(perStep, result.href, app, result.clickToPaintMs);
				}
			}
		}
		for (const [href, samples] of perStep) {
			rows.push({
				area: "client",
				metric: `tournament tab switch 4× CPU → ${href}`,
				unit: "ms",
				lowerIsBetter: true,
				samples,
			});
		}
	},

	async heap(browserInstance) {
		const samples = emptySamples(2);
		for (let round = 0; round < rounds(3); round++) {
			for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
				const result = await measureHeapAfterNavigations(
					browserInstance,
					app,
					HEAP_LOOP,
					USER,
				);
				samples[0][app].push(result.heapMb);
				samples[1][app].push(result.domNodes);
			}
		}
		rows.push({
			area: "client",
			metric: `heap after ${HEAP_LOOP.length - 1} navigations`,
			unit: "MB",
			lowerIsBetter: true,
			samples: samples[0],
		});
		rows.push({
			area: "client",
			metric: `DOM nodes after ${HEAP_LOOP.length - 1} navigations`,
			unit: "",
			lowerIsBetter: true,
			informational: true,
			samples: samples[1],
		});
	},
};

async function measureLoads(
	browserInstance: Browser,
	conditions: ClientConditions,
	roundCount: number,
	label: string,
) {
	for (const url of LOAD_PAGES) {
		const samples = emptySamples(6);
		for (let round = 0; round < roundCount; round++) {
			for (const app of round % 2 === 0 ? APPS : [...APPS].reverse()) {
				const result = await measureLoad(browserInstance, app, url, conditions);
				samples[0][app].push(result.hydratedMs);
				samples[1][app].push(result.tbtMs);
				samples[2][app].push(result.longestTaskMs);
				samples[3][app].push(result.taskMs);
				samples[4][app].push(result.criticalJsGzip / 1024);
				samples[5][app].push(result.criticalJsFiles);
			}
		}
		const metrics: Array<[string, string, boolean?]> = [
			["time to hydrated", "ms"],
			["TBT", "ms"],
			["longest task", "ms"],
			["main-thread task time", "ms"],
		];
		if (conditions.network === "none" && CRITICAL_JS_PAGES.includes(url)) {
			metrics.push(["critical JS gzip", "kB"], ["critical JS files", "", true]);
		}
		for (const [i, [metric, unit, informational]] of metrics.entries()) {
			rows.push({
				area: "client",
				metric: `${metric} ${url} (${label})`,
				unit,
				lowerIsBetter: true,
				informational,
				samples: samples[i],
			});
		}
		log(
			`  ${url} hydrated ${APPS.map((app) => median(samples[0][app]).toFixed(0)).join(" vs ")} ms`,
		);
	}
}

function report() {
	const lines: string[] = [];
	const header = "| area | metric | React | Solid | Δ | noise | gate |";
	lines.push(header, "|---|---|---|---|---|---|---|");
	const failures: string[] = [];
	for (const row of rows) {
		const react = median(row.samples.react);
		const solid = median(row.samples.solid);
		const deltaPct = ((solid - react) / react) * 100;
		const worsePct = row.lowerIsBetter ? deltaPct : -deltaPct;
		const noisePct = noise(row.samples.react, row.samples.solid, react);
		const verdict = row.informational
			? "info"
			: worsePct > GATE_PCT && Math.abs(deltaPct) > noisePct
				? "WORSE"
				: worsePct < -GATE_PCT && Math.abs(deltaPct) > noisePct
					? "better"
					: "ok";
		if (verdict === "WORSE") failures.push(row.metric);
		lines.push(
			`| ${row.area} | ${row.metric} | ${fmt(react)}${row.unit ? ` ${row.unit}` : ""} | ${fmt(solid)}${row.unit ? ` ${row.unit}` : ""} | ${Number.isFinite(deltaPct) ? `${deltaPct > 0 ? "+" : ""}${deltaPct.toFixed(1)}%` : "–"} | ${Number.isFinite(noisePct) ? `±${noisePct.toFixed(1)}%` : "–"} | ${verdict} |`,
		);
	}
	const summary = [
		`Perf comparison ${Temporal.Now.instant().toString({ smallestUnit: "second" })}${values.label ? ` (${values.label})` : ""}`,
		`load average at start ${loadAverageAtStart.map((value) => value.toFixed(1)).join(" ")}, at end ${os
			.loadavg()
			.map((value) => value.toFixed(1))
			.join(" ")}`,
		failures.length === 0
			? "gate: no metric worse than React beyond 5 % and noise"
			: `gate: ${failures.length} metric(s) worse: ${failures.join("; ")}`,
	];
	const output = [
		...summary,
		"",
		...lines,
		"",
		"Notes:",
		...notes.map((note) => `- ${note}`),
	].join("\n");
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(`\n${output}`);

	fs.mkdirSync(resultsDir(), { recursive: true });
	const stamp = Temporal.Now.instant()
		.toString({ smallestUnit: "second" })
		.replace(/[:.]/g, "-");
	const base = path.join(
		resultsDir(),
		`${stamp}${values.label ? `-${values.label}` : ""}`,
	);
	fs.writeFileSync(`${base}.md`, output);
	fs.writeFileSync(`${base}.json`, JSON.stringify({ rows, notes }, null, 2));
	log(`results: ${base}.md`);
}

/** ≈95 % interval of the difference of two medians, as a percentage of `reference`. */
function noise(a: number[], b: number[], reference: number) {
	const standardErrorOfMedian = (samples: number[]) => {
		if (samples.length < 2) return 0;
		const center = median(samples);
		const mad = median(samples.map((sample) => Math.abs(sample - center)));
		return (1.253 * 1.4826 * mad) / Math.sqrt(samples.length);
	};
	const combined = Math.hypot(
		standardErrorOfMedian(a),
		standardErrorOfMedian(b),
	);

	return ((2 * combined) / Math.abs(reference)) * 100;
}

function bothApps<T>(make: (app: AppName) => T) {
	return Object.fromEntries(APPS.map((app) => [app, make(app)])) as Record<
		AppName,
		T
	>;
}

function pick<T>(
	result: Record<AppName, T>,
	select: (value: T) => number[],
): Record<AppName, number[]> {
	return bothApps((app) => select(result[app]));
}

function emptySamples(count: number) {
	return Array.from({ length: count }, () => bothApps(() => [] as number[]));
}

function addSample(
	map: Map<string, Record<AppName, number[]>>,
	key: string,
	app: AppName,
	value: number,
) {
	if (!map.has(key))
		map.set(
			key,
			bothApps(() => []),
		);
	map.get(key)![app].push(value);
}

function fmtPair<T>(result: Record<AppName, T>, select: (value: T) => number) {
	return APPS.map((app) => select(result[app]).toFixed(2)).join(" vs ");
}

function fmt(value: number) {
	if (!Number.isFinite(value)) return "–";
	if (Math.abs(value) >= 100) return value.toFixed(0);
	if (Math.abs(value) >= 10) return value.toFixed(1);

	return value.toFixed(2);
}

function log(message: string) {
	// biome-ignore lint/suspicious/noConsole: CLI progress
	console.error(message);
}

if (values.build) {
	execFileSync("node", ["scripts/perf/build.ts"], {
		cwd: REPO_ROOT,
		stdio: "inherit",
	});
}
if (!values.attach) {
	prepareDatabases();
	process.on("exit", stopAll);
	process.on("SIGINT", () => process.exit(130));
	await startAll();
}

const browser = await chromium.launch();
try {
	for (const group of groups) {
		log(`— ${group}`);
		try {
			await GROUP_RUNNERS[group as (typeof GROUPS)[number]](browser);
		} catch (error) {
			notes.push(`group ${group} failed: ${String(error).split("\n")[0]}`);
			log(`  failed: ${error}`);
		}
	}
} finally {
	await browser.close();
}

report();
process.exit(0);
