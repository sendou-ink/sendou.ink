/**
 * Side channel into a server under measurement, preloaded with `node --import` so both apps get the same
 * one without touching their code. Listens on `PERF_PROBE_PORT`:
 *
 * - `GET /stats`: process CPU (user + system µs, all threads), GC time and count, heap and RSS
 * - `GET /gc`: forces a full collection when the server runs with `--expose-gc`
 * - `GET /profile/start`, `GET /profile/stop?out=<file>`: a V8 CPU profile of the server
 * - `GET /publish?channel=<channel>&event=<json>`: delivers a server event to the channel's open event
 *   streams through the app's event bus (it keeps its subscribers on `globalThis`)
 */
import fs from "node:fs";
import http from "node:http";
import { Session } from "node:inspector/promises";
import { PerformanceObserver } from "node:perf_hooks";

const port = Number(process.env.PERF_PROBE_PORT);
const gcTotals = { count: 0, ms: 0 };
let profilerSession: Session | null = null;

new PerformanceObserver((list) => {
	for (const entry of list.getEntries()) {
		gcTotals.count++;
		gcTotals.ms += entry.duration;
	}
}).observe({ type: "gc" });

const server = http.createServer(async (req, res) => {
	const url = new URL(req.url ?? "/", "http://probe");
	try {
		const body = await handle(url);
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify(body));
	} catch (error) {
		res.writeHead(500);
		res.end(String(error));
	}
});
server.listen(port, "127.0.0.1");
server.unref();

async function handle(url: URL) {
	switch (url.pathname) {
		case "/stats": {
			const cpu = process.cpuUsage();
			const memory = process.memoryUsage();
			return {
				cpuUs: cpu.user + cpu.system,
				gcCount: gcTotals.count,
				gcMs: gcTotals.ms,
				heapUsed: memory.heapUsed,
				rss: memory.rss,
			};
		}
		case "/gc": {
			globalThis.gc?.();
			return { ok: Boolean(globalThis.gc) };
		}
		case "/profile/start": {
			profilerSession = new Session();
			profilerSession.connect();
			await profilerSession.post("Profiler.enable");
			await profilerSession.post("Profiler.setSamplingInterval", {
				interval: 100,
			});
			await profilerSession.post("Profiler.start");
			return { ok: true };
		}
		case "/profile/stop": {
			if (!profilerSession) throw new Error("profiler not started");
			const { profile } = await profilerSession.post("Profiler.stop");
			profilerSession.disconnect();
			profilerSession = null;
			const out = url.searchParams.get("out");
			if (out) fs.writeFileSync(out, JSON.stringify(profile));
			return { ok: true, out };
		}
		case "/publish": {
			const subscribers = (
				globalThis as unknown as {
					__eventBusSubscribersByChannel?: Map<
						string,
						Set<{ queue: unknown[]; wake: (() => void) | null }>
					>;
				}
			).__eventBusSubscribersByChannel?.get(
				url.searchParams.get("channel") ?? "",
			);
			const event = JSON.parse(url.searchParams.get("event") ?? "null");
			for (const subscriber of subscribers ?? []) {
				subscriber.queue.push(event);
				subscriber.wake?.();
			}
			return { delivered: subscribers?.size ?? 0 };
		}
		default:
			throw new Error(`unknown probe path ${url.pathname}`);
	}
}
