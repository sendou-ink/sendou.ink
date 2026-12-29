/**
 * Client side measurements in Chromium through the compressing h2 proxy: cold and warm loads (critical JS,
 * hydration, long tasks), client navigations with and without a hover preload, the main-thread cost of a
 * revalidation, interactions (Event Timing) and the heap after a navigation loop.
 *
 * Hydration end is React's first commit (a devtools hook stub) or the Solid client's `data-hydrated`
 * attribute (set from `onHydrationEnd`). Third-party requests are aborted so internet latency stays out,
 * service workers are blocked.
 */
import zlib from "node:zlib";
import type { Browser, CDPSession, Page } from "@playwright/test";
import { probe, proxyOrigin, serverOrigin } from "./servers.ts";
import { sessionCookieHeader } from "./session-cookie.ts";
import type { AppName } from "./workspace.ts";

export interface ClientConditions {
	/** CPU slowdown factor, 1 = none. */
	cpu: number;
	network: "none" | "slow4g";
	/** User id to log in as, `null` = logged out. */
	viewer: number | null;
}

const SLOW_4G = {
	offline: false,
	latency: 150,
	downloadThroughput: (1.6 * 1024 * 1024) / 8,
	uploadThroughput: (750 * 1024) / 8,
};
const HYDRATION_TIMEOUT_MS = 90_000;
const gzipSizeByUrl = new Map<string, number>();

/** A fresh browser context logged in as the viewer, with the perf instrumentation installed. */
export async function openPage(
	browser: Browser,
	app: AppName,
	conditions: ClientConditions,
) {
	const context = await browser.newContext({
		ignoreHTTPSErrors: true,
		serviceWorkers: "block",
		viewport: { width: 1440, height: 900 },
		timezoneId: "Europe/Helsinki",
		locale: "en-US",
	});
	const origin = proxyOrigin(app);
	const cookies = [{ name: "timezone", value: "Europe/Helsinki", url: origin }];
	if (conditions.viewer !== null) {
		const [name, value] = sessionCookieHeader(conditions.viewer).split("=");
		cookies.push({ name, value, url: origin });
	}
	await context.addCookies(
		cookies.map((cookie) => ({
			...cookie,
			secure: true,
			sameSite: "Lax" as const,
		})),
	);
	await context.route(/^https?:\/\/(?!localhost[:/])/, (route) =>
		route.abort(),
	);
	await context.addInitScript(instrumentPage);

	const page = await context.newPage();
	if (process.env.PERF_DEBUG) {
		page.on("console", (message) =>
			// biome-ignore lint/suspicious/noConsole: debug output
			console.log(`[${app} console] ${message.text()}`),
		);
		page.on("pageerror", (error) =>
			// biome-ignore lint/suspicious/noConsole: debug output
			console.log(`[${app} pageerror] ${error}`),
		);
	}
	const cdp = await context.newCDPSession(page);
	await cdp.send("Performance.enable", { timeDomain: "threadTicks" });
	await cdp.send("Network.enable");
	if (conditions.cpu > 1) {
		await cdp.send("Emulation.setCPUThrottlingRate", { rate: conditions.cpu });
	}
	if (conditions.network === "slow4g") {
		await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
	}
	const network = trackNetwork(cdp);

	return { context, page, cdp, origin, network };
}

export interface LoadResult {
	hydratedMs: number;
	fcpMs: number;
	lcpMs: number;
	tbtMs: number;
	longestTaskMs: number;
	taskMs: number;
	/** JS files and bytes (as delivered, brotli) that finished loading before hydration. */
	criticalJsFiles: number;
	criticalJsBrotli: number;
	/** The same files gzipped (level 6), comparable to the earlier audits. */
	criticalJsGzip: number;
	allJsFiles: number;
	requests: number;
	documentBytes: number;
}

/** Loads `url` in a fresh context (after one priming load in the same context when `warm`). */
export async function measureLoad(
	browser: Browser,
	app: AppName,
	url: string,
	conditions: ClientConditions,
	{ warm = false }: { warm?: boolean } = {},
): Promise<LoadResult> {
	const { context, page, cdp, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		if (warm) {
			await page.goto(`${origin}${url}`, { waitUntil: "load" });
			await waitForHydration(page);
			await page.waitForTimeout(1500);
			await page.goto("about:blank");
		}
		network.reset();
		const before = await taskMetrics(cdp);
		await page.goto(`${origin}${url}`, {
			waitUntil: "load",
			timeout: HYDRATION_TIMEOUT_MS,
		});
		await waitForHydration(page);
		await page.waitForTimeout(conditions.network === "slow4g" ? 4000 : 2000);
		const after = await taskMetrics(cdp);

		const inPage = await page.evaluate(() => {
			const perf = window.__perf;
			const fcp =
				performance.getEntriesByName("first-contentful-paint")[0]?.startTime ??
				0;
			const scripts = performance
				.getEntriesByType("resource")
				.filter((entry) => /\.m?js(\?|$)/.test(entry.name))
				.map((entry) => {
					const resource = entry as PerformanceResourceTiming;
					return {
						url: resource.name,
						end: resource.responseEnd,
						bytes: resource.encodedBodySize,
					};
				});
			const navigation = performance.getEntriesByType(
				"navigation",
			)[0] as PerformanceNavigationTiming;
			return {
				hydratedAt: perf.hydratedAt ?? -1,
				fcp,
				lcp: perf.lcp,
				tbt: perf.longTasks
					.filter(([start]) => start >= fcp)
					.reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0),
				longest: Math.max(0, ...perf.longTasks.map(([, duration]) => duration)),
				scripts,
				documentBytes: navigation.encodedBodySize,
			};
		});

		const critical = inPage.scripts.filter(
			(script) => script.end <= inPage.hydratedAt,
		);
		let criticalJsGzip = 0;
		for (const script of critical) {
			criticalJsGzip += await gzipSize(app, script.url);
		}

		return {
			hydratedMs: inPage.hydratedAt,
			fcpMs: inPage.fcp,
			lcpMs: inPage.lcp,
			tbtMs: inPage.tbt,
			longestTaskMs: inPage.longest,
			taskMs: after.taskMs - before.taskMs,
			criticalJsFiles: critical.length,
			criticalJsBrotli: critical.reduce((sum, script) => sum + script.bytes, 0),
			criticalJsGzip,
			allJsFiles: inPage.scripts.length,
			requests: network.finished().length,
			documentBytes: inPage.documentBytes,
		};
	} finally {
		await context.close();
	}
}

export interface NavigationStep {
	/** CSS selector of the link to click on the current page; the first visible match is used. */
	link: string;
}

export interface NavigationStepResult {
	href: string;
	/** Click to the first frame showing the new page's content. */
	clickToPaintMs: number;
	/** Main-thread task time from the click until the page settled. */
	taskMs: number;
	dataRequests: number;
}

/**
 * Starts at `startUrl` and follows `steps` by clicking real links. With `hoverPreload` the pointer rests
 * on the link until the preload it triggers has finished before clicking; without it the click is a
 * synthetic one, so no hover intent precedes it.
 */
export async function measureNavigationChain(
	browser: Browser,
	app: AppName,
	startUrl: string,
	steps: NavigationStep[],
	conditions: ClientConditions,
	{ hoverPreload }: { hoverPreload: boolean },
): Promise<NavigationStepResult[]> {
	const { context, page, cdp, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${startUrl}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network);

		const results: NavigationStepResult[] = [];
		for (const step of steps) {
			const link = page.locator(step.link).filter({ visible: true }).first();
			const href = (await link.getAttribute("href")) ?? "";
			await link.scrollIntoViewIfNeeded();
			if (hoverPreload) {
				await link.hover();
				await page.waitForTimeout(100);
				await waitForQuiet(page, network);
			}
			network.reset();
			const before = await taskMetrics(cdp);
			const targetPath = new URL(href, origin).pathname;
			await page.evaluate(armNavigationTimer, targetPath);
			if (process.env.PERF_DEBUG) {
				// biome-ignore lint/suspicious/noConsole: debug output
				console.log(`[${app}] ${page.url()} → ${href}`);
			}
			if (hoverPreload) {
				await link.click();
			} else {
				await link.evaluate((element: HTMLElement) =>
					element.dispatchEvent(
						new MouseEvent("click", {
							bubbles: true,
							cancelable: true,
							button: 0,
						}),
					),
				);
			}
			await page.waitForFunction(() => window.__perf.navigationPaintAt, null, {
				timeout: 60_000,
				polling: 50,
			});
			await waitForQuiet(page, network);
			const after = await taskMetrics(cdp);
			const timing = await page.evaluate(() => ({
				clickAt: window.__perf.navigationClickAt,
				paintAt: window.__perf.navigationPaintAt,
			}));
			results.push({
				href,
				clickToPaintMs: (timing.paintAt ?? 0) - (timing.clickAt ?? 0),
				taskMs: after.taskMs - before.taskMs,
				dataRequests: network
					.finished()
					.filter((request) => isDataRequest(request.url)).length,
			});
		}

		return results;
	} finally {
		await context.close();
	}
}

export interface RevalidationResult {
	/** Main-thread task time per revalidation beyond the idle rate. */
	taskMs: number;
	dataRequests: number;
	dataBytes: number;
}

/**
 * Loads `url` as a logged in viewer and has the server deliver `count` revalidate events to the viewer's
 * event stream (the same path a broadcast from another user's action takes), measuring each update.
 */
export async function measureRevalidations(
	browser: Browser,
	app: AppName,
	url: string,
	conditions: ClientConditions,
	count: number,
): Promise<RevalidationResult[]> {
	if (conditions.viewer === null)
		throw new Error("revalidation needs a viewer");
	const { context, page, cdp, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${url}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network, 1500);

		const idleStart = await taskMetrics(cdp);
		const idleStartedAt = performance.now();
		await page.waitForTimeout(2000);
		const idleEnd = await taskMetrics(cdp);
		const idleRate =
			(idleEnd.taskMs - idleStart.taskMs) / (performance.now() - idleStartedAt);

		const results: RevalidationResult[] = [];
		for (let i = 0; i < count; i++) {
			network.reset();
			const before = await taskMetrics(cdp);
			const startedAt = performance.now();
			const { delivered } = (await probe(
				app,
				`publish?channel=${encodeURIComponent(`user__${conditions.viewer}`)}&event=${encodeURIComponent(JSON.stringify({ kind: "revalidate", spreadMs: 0 }))}`,
			)) as { delivered: number };
			if (delivered === 0) throw new Error(`${app}: no event stream open`);
			await waitFor(
				() => network.finished().some((request) => isDataRequest(request.url)),
				10_000,
			);
			await waitForQuiet(page, network, 500);
			const after = await taskMetrics(cdp);
			const dataRequests = network
				.finished()
				.filter((request) => isDataRequest(request.url));
			results.push({
				taskMs:
					after.taskMs -
					before.taskMs -
					idleRate * (performance.now() - startedAt),
				dataRequests: dataRequests.length,
				dataBytes: dataRequests.reduce(
					(sum, request) => sum + request.bytes,
					0,
				),
			});
		}

		return results;
	} finally {
		await context.close();
	}
}

export interface InteractionResult {
	/** Longest Event Timing duration (input to next paint) among the interaction's events. */
	maxEventMs: number;
	/** Sum of the events' processing time (handlers). */
	processingMs: number;
	taskMs: number;
}

/**
 * Runs `act` on a hydrated `url` and measures it: the Event Timing entries it produced and the
 * main-thread task time until the page went quiet.
 */
export async function measureInteraction(
	browser: Browser,
	app: AppName,
	url: string,
	conditions: ClientConditions,
	act: (page: Page) => Promise<void>,
	prepare?: (page: Page) => Promise<void>,
): Promise<InteractionResult> {
	const { context, page, cdp, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${url}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network, 1000);
		await prepare?.(page);
		await page.evaluate(() => {
			window.__perf.events = [];
		});
		const before = await taskMetrics(cdp);
		await act(page);
		await waitForQuiet(page, network, 500);
		const after = await taskMetrics(cdp);
		const events = await page.evaluate(() => window.__perf.events);

		return {
			maxEventMs: Math.max(0, ...events.map((event) => event.duration)),
			processingMs: events.reduce(
				(sum, event) => sum + event.processingEnd - event.processingStart,
				0,
			),
			taskMs: after.taskMs - before.taskMs,
		};
	} finally {
		await context.close();
	}
}

export interface HeapResult {
	heapMb: number;
	domNodes: number;
	jsEventListeners: number;
}

/** Client-navigates through `urls` (by router), then collects garbage and reads the heap. */
export async function measureHeapAfterNavigations(
	browser: Browser,
	app: AppName,
	urls: string[],
	conditions: ClientConditions,
): Promise<HeapResult> {
	const { context, page, cdp, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${urls[0]}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network);
		for (const url of urls.slice(1)) {
			const targetPath = new URL(url, origin).pathname;
			await page.evaluate(armNavigationTimer, targetPath);
			await page.evaluate(clientNavigate, url);
			await page.waitForFunction(() => window.__perf.navigationPaintAt, null, {
				timeout: 60_000,
				polling: 50,
			});
			await waitForQuiet(page, network, 300);
		}
		await cdp.send("HeapProfiler.collectGarbage");
		await cdp.send("HeapProfiler.collectGarbage");
		const heap = await cdp.send("Runtime.getHeapUsage");
		const counters = await cdp.send("Memory.getDOMCounters");

		return {
			heapMb: heap.usedSize / 1024 / 1024,
			domNodes: counters.nodes,
			jsEventListeners: counters.jsEventListeners,
		};
	} finally {
		await context.close();
	}
}

export async function waitForHydration(page: Page) {
	await page.waitForFunction(() => window.__perf.hydratedAt !== null, null, {
		timeout: HYDRATION_TIMEOUT_MS,
		polling: 50,
	});
}

/** A data request of a client navigation or revalidation (React Router `.data`, Solid server functions). */
export function isDataRequest(url: string) {
	const { pathname } = new URL(url);
	return pathname.endsWith(".data") || pathname.startsWith("/_server");
}

declare global {
	interface Window {
		__perf: {
			hydratedAt: number | null;
			lcp: number;
			longTasks: Array<[number, number]>;
			events: Array<{
				name: string;
				duration: number;
				processingStart: number;
				processingEnd: number;
			}>;
			navigationClickAt: number | null;
			navigationPaintAt: number | null;
			fetchesInFlight: number;
			lastFetchEndAt: number;
		};
		__REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown;
		__reactRouterDataRouter?: { navigate: (to: string) => Promise<void> };
	}
}

/** Runs in every page before its scripts. */
function instrumentPage() {
	const perf: Window["__perf"] = {
		hydratedAt: null,
		lcp: 0,
		longTasks: [],
		events: [],
		navigationClickAt: null,
		navigationPaintAt: null,
		fetchesInFlight: 0,
		lastFetchEndAt: 0,
	};
	const originalFetch = window.fetch;
	window.fetch = (...args) => {
		perf.fetchesInFlight++;
		return originalFetch(...args).finally(() => {
			perf.fetchesInFlight--;
			perf.lastFetchEndAt = performance.now();
		});
	};
	window.__perf = perf;
	const markHydrated = () => {
		if (perf.hydratedAt === null) perf.hydratedAt = performance.now();
	};
	window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
		supportsFiber: true,
		isDisabled: false,
		renderers: new Map(),
		inject: () => 1,
		onScheduleFiberRoot() {},
		onCommitFiberRoot: markHydrated,
		onCommitFiberUnmount() {},
		onPostCommitFiberRoot() {},
		checkDCE() {},
	};
	new MutationObserver(() => {
		if (document.documentElement?.dataset.hydrated) markHydrated();
	}).observe(document, {
		subtree: true,
		attributes: true,
		attributeFilter: ["data-hydrated"],
	});
	performance.setResourceTimingBufferSize(10_000);
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries()) {
			perf.longTasks.push([entry.startTime, entry.duration]);
		}
	}).observe({ type: "longtask", buffered: true });
	new PerformanceObserver((list) => {
		const entries = list.getEntries();
		perf.lcp = entries[entries.length - 1]?.startTime ?? perf.lcp;
	}).observe({ type: "largest-contentful-paint", buffered: true });
	new PerformanceObserver((list) => {
		for (const entry of list.getEntries() as PerformanceEventTiming[]) {
			perf.events.push({
				name: entry.name,
				duration: entry.duration,
				processingStart: entry.processingStart,
				processingEnd: entry.processingEnd,
			});
		}
	}).observe({
		type: "event",
		durationThreshold: 16,
		buffered: false,
	} as PerformanceObserverInit);
}

/**
 * In the page: marks the frame that shows the new page after the next click (or `clientNavigate`): the
 * first frame at `targetPath`, with no fetch in flight, after the DOM changed following the last fetch
 * (the navigation's data). The URL alone is not enough, both routers update it before rendering.
 */
function armNavigationTimer(targetPath: string) {
	const perf = window.__perf;
	perf.navigationClickAt = null;
	perf.navigationPaintAt = null;
	const armedAt = performance.now();
	let lastMutationAt = 0;
	const observer = new MutationObserver((records) => {
		const pageChanged = records.some((record) => {
			const element =
				record.target instanceof Element
					? record.target
					: record.target.parentElement;
			return !element?.closest("#nprogress");
		});
		if (pageChanged) lastMutationAt = performance.now();
	});
	observer.observe(document.body, {
		subtree: true,
		childList: true,
		characterData: true,
	});
	document.addEventListener(
		"click",
		(event) => {
			perf.navigationClickAt = event.timeStamp;
		},
		{ capture: true, once: true },
	);
	// the first frame after the page last changed, taken once no request has been running for a moment: a request
	// changing nothing (the page view report) may end after it
	const SETTLED_AFTER_MS = 150;
	let paintAt: number | null = null;
	let paintedMutationAt = 0;
	const check = (frameAt: number) => {
		const startedAt = perf.navigationClickAt ?? armedAt;
		if (lastMutationAt > Math.max(startedAt, paintedMutationAt)) {
			paintedMutationAt = lastMutationAt;
			paintAt = frameAt;
		}
		if (
			decodeURIComponent(location.pathname).startsWith(
				decodeURIComponent(targetPath),
			) &&
			perf.fetchesInFlight === 0 &&
			performance.now() - perf.lastFetchEndAt > SETTLED_AFTER_MS &&
			paintAt !== null
		) {
			perf.navigationPaintAt = paintAt;
			perf.navigationClickAt ??= armedAt;
			observer.disconnect();
			return;
		}
		requestAnimationFrame(check);
	};
	requestAnimationFrame(check);
}

/** In the page: a client-side navigation through the app's router. */
function clientNavigate(url: string) {
	if (window.__reactRouterDataRouter) {
		void window.__reactRouterDataRouter.navigate(url);
		return;
	}
	// the Solid router handles clicks on same-origin anchors
	const anchor = document.createElement("a");
	anchor.href = url;
	document.body.append(anchor);
	anchor.click();
	anchor.remove();
}

async function taskMetrics(cdp: CDPSession) {
	const { metrics } = await cdp.send("Performance.getMetrics");
	const value = (name: string) =>
		metrics.find((metric) => metric.name === name)?.value ?? 0;

	return {
		taskMs: value("TaskDuration") * 1000,
		scriptMs: value("ScriptDuration") * 1000,
	};
}

function trackNetwork(cdp: CDPSession) {
	const inflight = new Map<string, { url: string; method: string }>();
	let done: Array<{
		url: string;
		method: string;
		bytes: number;
		endedAt: number;
	}> = [];
	let lastActivityAt = performance.now();
	cdp.on("Network.requestWillBeSent", (event) => {
		if (event.request.url.startsWith("data:")) return;
		if (event.request.headers.Accept === "text/event-stream") return;
		if (new URL(event.request.url).pathname === "/sse") return;
		inflight.set(event.requestId, {
			url: event.request.url,
			method: event.request.method,
		});
		lastActivityAt = performance.now();
	});
	const finish = (requestId: string, bytes: number) => {
		const request = inflight.get(requestId);
		if (request === undefined) return;
		inflight.delete(requestId);
		lastActivityAt = performance.now();
		done.push({ ...request, bytes, endedAt: lastActivityAt });
	};
	cdp.on("Network.loadingFinished", (event) =>
		finish(event.requestId, event.encodedDataLength),
	);
	cdp.on("Network.loadingFailed", (event) => finish(event.requestId, 0));

	return {
		reset() {
			done = [];
		},
		finished: () => done,
		quietFor: () =>
			inflight.size > 0 ? 0 : performance.now() - lastActivityAt,
	};
}

async function waitForQuiet(
	page: Page,
	network: ReturnType<typeof trackNetwork>,
	quietMs = 400,
) {
	const deadline = performance.now() + 30_000;
	while (performance.now() < deadline && network.quietFor() < quietMs) {
		await page.waitForTimeout(50);
	}
}

async function waitFor(predicate: () => boolean, timeoutMs: number) {
	const deadline = performance.now() + timeoutMs;
	while (!predicate()) {
		if (performance.now() > deadline) throw new Error("timed out");
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
}

async function gzipSize(app: AppName, url: string) {
	const { pathname, search } = new URL(url);
	const key = `${app}${pathname}${search}`;
	const cached = gzipSizeByUrl.get(key);
	if (cached !== undefined) return cached;

	const response = await fetch(`${serverOrigin(app)}${pathname}${search}`, {
		headers: { "accept-encoding": "identity" },
	});
	const size = zlib.gzipSync(Buffer.from(await response.arrayBuffer()), {
		level: 6,
	}).length;
	gzipSizeByUrl.set(key, size);

	return size;
}

export interface MutationResult {
	/** Requests from the action until the page settled, e.g. `POST /settings`, `GET /settings.data`. */
	requests: string[];
	/** Server CPU over the round trip, ms. */
	serverCpuMs: number;
	/** From the action until the last of its requests finished, ms. */
	wallMs: number;
}

/** Runs a mutation through the UI and measures its round trip: requests, server CPU, wall time. */
export async function measureMutation(
	browser: Browser,
	app: AppName,
	url: string,
	conditions: ClientConditions,
	act: (page: Page) => Promise<void>,
	prepare?: (page: Page) => Promise<void>,
): Promise<MutationResult> {
	const { context, page, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${url}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network, 1000);
		if (prepare) {
			await prepare(page);
			await waitForQuiet(page, network, 500);
		}
		network.reset();
		const before = await probe(app, "stats");
		const startedAt = performance.now();
		await act(page);
		await waitFor(() => network.finished().length > 0, 10_000);
		await waitForQuiet(page, network, 750);
		const after = await probe(app, "stats");
		const requests = network
			.finished()
			.filter((request) => !isStaticAsset(request.url));

		return {
			requests: requests.map(
				(request) => `${request.method} ${new URL(request.url).pathname}`,
			),
			serverCpuMs: (after.cpuUs - before.cpuUs) / 1000,
			wallMs:
				Math.max(...requests.map((request) => request.endedAt)) - startedAt,
		};
	} finally {
		await context.close();
	}
}

/** The requests a client navigation from `fromUrl` to `toUrl` makes, for replaying against the server. */
export async function captureNavigationRequests(
	browser: Browser,
	app: AppName,
	fromUrl: string,
	toUrl: string,
	conditions: ClientConditions,
) {
	const { context, page, origin, network } = await openPage(
		browser,
		app,
		conditions,
	);
	try {
		await page.goto(`${origin}${fromUrl}`, { waitUntil: "load" });
		await waitForHydration(page);
		await waitForQuiet(page, network, 1000);
		const captured: Array<{
			method: string;
			url: string;
			headers: Record<string, string>;
			body?: string;
		}> = [];
		page.on("request", async (request) => {
			const requestUrl = new URL(request.url());
			if (
				requestUrl.origin !== origin ||
				isStaticAsset(request.url()) ||
				requestUrl.pathname === "/sse"
			) {
				return;
			}
			const headers = await request.allHeaders();
			captured.push({
				method: request.method(),
				url: `${requestUrl.pathname}${requestUrl.search}`,
				headers: Object.fromEntries(
					Object.entries(headers).filter(
						([name]) => !name.startsWith(":") && name !== "accept-encoding",
					),
				),
				body: request.postData() ?? undefined,
			});
		});
		await page.evaluate(armNavigationTimer, new URL(toUrl, origin).pathname);
		await page.evaluate(clientNavigate, toUrl);
		await page.waitForFunction(() => window.__perf.navigationPaintAt, null, {
			timeout: 60_000,
			polling: 50,
		});
		await waitForQuiet(page, network, 750);

		return captured.map((request) => ({
			...request,
			headers: { ...request.headers, "accept-encoding": "identity" },
		}));
	} finally {
		await context.close();
	}
}

function isStaticAsset(url: string) {
	const { pathname } = new URL(url);
	return (
		pathname.startsWith("/assets/") ||
		/\.(png|jpe?g|avif|webp|svg|gif|woff2?|css|js|json|ico|mp3|webmanifest)$/.test(
			pathname,
		)
	);
}
