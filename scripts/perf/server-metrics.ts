/**
 * Server side measurements, made straight against each app's server (no proxy): CPU per request read from
 * the probe over interleaved blocks of sequential requests, latency, and throughput at a fixed concurrency
 * in alternating windows. A "case" is a list of requests that belong together (one document, or every
 * data request one client navigation makes), so the two apps are compared per user-visible step even
 * when they split it into a different number of requests.
 */
import * as R from "remeda";
import { probe, serverOrigin } from "./servers.ts";
import type { AppName } from "./workspace.ts";

/** A request as replayed against a server; `url` is a path with its query. */
export interface ReplayRequest {
	method: string;
	url: string;
	headers: Record<string, string>;
	body?: string;
}

export interface CaseCpuResult {
	/** Median over blocks of server CPU per case, ms (all threads, GC included). */
	cpuMs: number;
	/** Server CPU per case of every block, ms. */
	cpuSamples: number[];
	/** Median over blocks of GC time per case, ms. */
	gcMs: number;
	/** Median wall time of one case, ms. */
	wallMs: number;
	/** Response bytes of one case (uncompressed). */
	bytes: number;
	requests: number;
	statuses: number[];
}

/**
 * Server CPU of `cases[app]` for both apps: `rounds` rounds, each one block of `perBlock` sequential
 * repetitions per app, the app order alternating every round.
 */
export async function measureCaseCpu(
	cases: Record<AppName, ReplayRequest[]>,
	{
		rounds,
		perBlock,
		warmup,
	}: { rounds: number; perBlock: number; warmup: number },
): Promise<Record<AppName, CaseCpuResult>> {
	const apps = Object.keys(cases) as AppName[];
	const samples = Object.fromEntries(
		apps.map((app) => [
			app,
			{ cpu: [] as number[], gc: [] as number[], wall: [] as number[] },
		]),
	) as Record<AppName, { cpu: number[]; gc: number[]; wall: number[] }>;
	const last = {} as Record<AppName, { bytes: number; statuses: number[] }>;

	for (const app of apps) {
		for (let i = 0; i < warmup; i++) last[app] = await runCase(app, cases[app]);
	}

	for (let round = 0; round < rounds; round++) {
		const order = round % 2 === 0 ? apps : [...apps].reverse();
		for (const app of order) {
			const before = await probe(app, "stats");
			for (let i = 0; i < perBlock; i++) {
				const startedAt = performance.now();
				last[app] = await runCase(app, cases[app]);
				samples[app].wall.push(performance.now() - startedAt);
			}
			const after = await probe(app, "stats");
			samples[app].cpu.push((after.cpuUs - before.cpuUs) / 1000 / perBlock);
			samples[app].gc.push((after.gcMs - before.gcMs) / perBlock);
		}
	}

	return Object.fromEntries(
		apps.map((app) => [
			app,
			{
				cpuMs: median(samples[app].cpu),
				cpuSamples: samples[app].cpu,
				gcMs: median(samples[app].gc),
				wallMs: median(samples[app].wall),
				bytes: last[app].bytes,
				requests: cases[app].length,
				statuses: last[app].statuses,
			},
		]),
	) as Record<AppName, CaseCpuResult>;
}

/** Completed cases per second at `concurrency`, one sample per alternating `windowMs` window. */
export async function measureThroughput(
	cases: Record<AppName, ReplayRequest[]>,
	{
		windows,
		windowMs,
		concurrency,
	}: { windows: number; windowMs: number; concurrency: number },
): Promise<Record<AppName, number[]>> {
	const apps = Object.keys(cases) as AppName[];
	const rates = Object.fromEntries(apps.map((app) => [app, [] as number[]]));

	for (let window = 0; window < windows; window++) {
		const order = window % 2 === 0 ? apps : [...apps].reverse();
		for (const app of order) {
			let completed = 0;
			const endsAt = performance.now() + windowMs;
			await Promise.all(
				R.range(0, concurrency).map(async () => {
					while (performance.now() < endsAt) {
						await runCase(app, cases[app]);
						completed++;
					}
				}),
			);
			rates[app].push(completed / (windowMs / 1000));
		}
	}

	return rates as Record<AppName, number[]>;
}

/** A document request as a browser sends it, logged in when `cookie` is given. */
export function documentRequest(
	url: string,
	cookie: string | null,
): ReplayRequest {
	return {
		method: "GET",
		url,
		headers: {
			accept: "text/html,application/xhtml+xml",
			"accept-encoding": "identity",
			cookie: ["timezone=Europe/Helsinki", cookie].filter(Boolean).join("; "),
		},
	};
}

export function median(values: number[]) {
	if (values.length === 0) return Number.NaN;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = Math.floor(sorted.length / 2);

	return sorted.length % 2
		? sorted[middle]
		: (sorted[middle - 1] + sorted[middle]) / 2;
}

async function runCase(app: AppName, requests: ReplayRequest[]) {
	let bytes = 0;
	const statuses: number[] = [];
	for (const request of requests) {
		const response = await fetch(`${serverOrigin(app)}${request.url}`, {
			method: request.method,
			headers: request.headers,
			body: request.body,
			redirect: "manual",
		});
		const body = await response.arrayBuffer();
		bytes += body.byteLength;
		statuses.push(response.status);
	}

	return { bytes, statuses };
}
