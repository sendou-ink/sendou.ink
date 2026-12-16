/**
 * CPU profile of one app's server while it serves `count` requests of a page, through the probe, with a
 * summary of self time by package and by function. Run against servers started by `serve.ts`.
 *
 * node scripts/perf/profile-server.ts --app=solid --url=/to/4602/teams [--user] [--count=200] [--top=40]
 *
 * With `--nav-from=/leaderboards` it profiles the requests of a client side navigation from that page
 * to `--url` instead (as the signed in admin), captured once in a browser through the proxy.
 *
 * The profile is written to `<work dir>/results/<app>-<page>.cpuprofile` (open it in Chrome DevTools).
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { captureNavigationRequests } from "./client-metrics.ts";
import { documentRequest, type ReplayRequest } from "./server-metrics.ts";
import { probe, serverOrigin } from "./servers.ts";
import { sessionCookieHeader } from "./session-cookie.ts";
import { ADMIN_ID, type AppName, resultsDir } from "./workspace.ts";

interface ProfileNode {
	id: number;
	callFrame: { functionName: string; url: string; lineNumber: number };
	children?: number[];
}

const { values } = parseArgs({
	options: {
		app: { type: "string", default: "solid" },
		url: { type: "string", default: "/" },
		user: { type: "boolean", default: false },
		count: { type: "string", default: "200" },
		top: { type: "string", default: "40" },
		"nav-from": { type: "string" },
	},
});
const app = values.app as AppName;
const requests = values["nav-from"]
	? await navigationRequests(values["nav-from"])
	: [
			documentRequest(
				values.url,
				values.user ? sessionCookieHeader(ADMIN_ID) : null,
			),
		];
const count = Number(values.count);

const send = async () => {
	for (const request of requests) {
		const response = await fetch(`${serverOrigin(app)}${request.url}`, {
			method: request.method,
			headers: request.headers,
			body: request.body,
			redirect: "manual",
		});
		await response.arrayBuffer();
	}
};

for (let i = 0; i < 20; i++) await send();
fs.mkdirSync(resultsDir(), { recursive: true });
const out = path.join(
	resultsDir(),
	`${app}-${values.url.replace(/[^a-z0-9]+/gi, "_")}.cpuprofile`,
);
const before = await probe(app, "stats");
await probe(app, "profile/start");
for (let i = 0; i < count; i++) await send();
await probe(app, `profile/stop?out=${encodeURIComponent(out)}`);
const after = await probe(app, "stats");

const profile = JSON.parse(fs.readFileSync(out, "utf8")) as {
	nodes: ProfileNode[];
	samples: number[];
	timeDeltas: number[];
};
const nodeById = new Map(profile.nodes.map((node) => [node.id, node]));
const selfUs = new Map<number, number>();
profile.samples.forEach((id, i) => {
	selfUs.set(id, (selfUs.get(id) ?? 0) + (profile.timeDeltas[i] ?? 0));
});
const total = [...selfUs.values()].reduce((sum, value) => sum + value, 0);
const byPackage = new Map<string, number>();
const byFunction = new Map<string, number>();
for (const [id, us] of selfUs) {
	const frame = nodeById.get(id)!.callFrame;
	const pkg = packageOf(frame.url, frame.functionName);
	byPackage.set(pkg, (byPackage.get(pkg) ?? 0) + us);
	const key = `${frame.functionName || "(anonymous)"} ${shortUrl(frame.url)}:${frame.lineNumber + 1}`;
	byFunction.set(key, (byFunction.get(key) ?? 0) + us);
}

const print = (title: string, map: Map<string, number>, limit: number) => {
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(`\n${title}`);
	for (const [key, us] of [...map]
		.sort((a, b) => b[1] - a[1])
		.slice(0, limit)) {
		// biome-ignore lint/suspicious/noConsole: CLI output
		console.log(
			`${((us / total) * 100).toFixed(1).padStart(5)}%  ${(us / 1000 / count).toFixed(3)} ms/req  ${key}`,
		);
	}
};
// biome-ignore lint/suspicious/noConsole: CLI output
console.log(
	`${app} ${values.url}${values.user ? " (user)" : ""}: ${count} requests, process CPU ${((after.cpuUs - before.cpuUs) / 1000 / count).toFixed(2)} ms/req, GC ${((after.gcMs - before.gcMs) / count).toFixed(2)} ms/req, sampled ${(total / 1000 / count).toFixed(2)} ms/req (main thread)\nprofile: ${out}`,
);
print("self time by package", byPackage, 25);
print("self time by function", byFunction, Number(values.top));

async function navigationRequests(fromUrl: string): Promise<ReplayRequest[]> {
	const browser = await chromium.launch();
	try {
		const captured = await captureNavigationRequests(
			browser,
			app,
			fromUrl,
			values.url,
			{ cpu: 1, network: "none", viewer: ADMIN_ID },
		);
		// biome-ignore lint/suspicious/noConsole: CLI output
		console.log(
			captured
				.map((request) => `${request.method} ${request.url.slice(0, 80)}`)
				.join("\n"),
		);

		return captured;
	} finally {
		await browser.close();
	}
}

function packageOf(url: string, functionName: string) {
	if (!url) return functionName.startsWith("(") ? functionName : "(native)";
	const match = url.match(
		/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/,
	);
	if (match) return match[1];
	if (url.startsWith("node:")) return "node:";
	const asset = url.match(/assets\/([^/]+?)(?:-[\w-]{8})?\.js$/);
	if (asset) return `app:${asset[1]}`;

	return shortUrl(url);
}

function shortUrl(url: string) {
	return url.replace(/^file:\/\/.*?\/(build|dist)\//, "$1/");
}
