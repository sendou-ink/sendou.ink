/**
 * Starts both measured servers and the proxy (fresh database copies) and keeps them running until
 * interrupted, for exploring by hand or running single measurement modules against them.
 *
 * node scripts/perf/serve.ts [--keep-db]
 */
import { parseArgs } from "node:util";
import {
	prepareDatabases,
	proxyOrigin,
	serverOrigin,
	startAll,
	stopAll,
} from "./servers.ts";
import { APPS } from "./workspace.ts";

const { values } = parseArgs({
	options: { "keep-db": { type: "boolean", default: false } },
});

if (!values["keep-db"]) prepareDatabases();
process.on("SIGINT", () => {
	stopAll();
	process.exit(0);
});
process.on("SIGTERM", () => {
	stopAll();
	process.exit(0);
});
await startAll();
for (const app of APPS) {
	// biome-ignore lint/suspicious/noConsole: CLI output
	console.log(`${app}: ${serverOrigin(app)} (proxy ${proxyOrigin(app)})`);
}
setInterval(() => {}, 60_000);
