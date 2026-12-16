import { readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const ROUTE_TABLE_STUB =
	"export const routes = []; export const resourcePatterns = [];";

/**
 * Keeps the app's server code out of the components showcase, which renders outside the app: only the
 * app's own build turns the `"use server"` modules (`*.remote.ts` and the files of a feature's `api` folder) into server function calls, here each
 * of their functions throws instead. The route table, which reaches every route through them, is
 * swapped for an empty one.
 */
export function stubServerFunctions(routeTableFile: string): Plugin {
	const resolvedRouteTable = path.resolve(routeTableFile);

	return {
		name: "stub-server-functions",
		enforce: "pre",
		load(id) {
			if (id === resolvedRouteTable) return ROUTE_TABLE_STUB;
			if (
				!id.endsWith(".remote.ts") &&
				!/\/app\/features\/[^/]+\/api\/[^/]+\.ts$/.test(id)
			) {
				return null;
			}

			const functionNames = readFileSync(id, "utf8").matchAll(
				/^export (?:async function|const) (\w+)/gm,
			);

			return [...functionNames]
				.map(
					([, name]) =>
						`export function ${name}() { throw new Error("Server functions don't run in the components showcase"); }`,
				)
				.join("\n");
		},
	};
}
