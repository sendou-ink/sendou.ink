import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

const ROUTE_MANIFEST_ID = "virtual:file-routes";
const ROUTE_MANIFEST_STUB = "export default []; export const pageRoutes = [];";

/**
 * Keeps the app's server code out of the components showcase, which renders outside the app: only the
 * app's own build turns the `"use server"` modules (the files of a feature's `api` folder) into server function calls, here
 * each of their functions throws instead. The route manifest, which reaches every route through them, is
 * an empty one.
 */
export function stubServerFunctions(): Plugin {
	return {
		name: "stub-server-functions",
		enforce: "pre",
		resolveId(id) {
			return id === ROUTE_MANIFEST_ID ? id : null;
		},
		load(id) {
			if (id === ROUTE_MANIFEST_ID) return ROUTE_MANIFEST_STUB;
			if (!/\/app\/features\/[^/]+\/api\/[^/]+\.ts$/.test(id)) return null;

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
