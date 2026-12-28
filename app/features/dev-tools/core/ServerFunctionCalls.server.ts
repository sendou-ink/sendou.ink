/**
 * A query or mutation runs as a server function call (`/_server/<id>`) whose URL says nothing readable. Recovers what
 * to show of it in the requests log: the page it was called from, whether it is a query or a mutation and which
 * function it is, from the function id: `<name>-<xxHash32 of its module's path>`, as `@solidjs/vite-plugin` names it.
 */
import { calledServerFunctionId } from "~/modules/server-functions/called-function";
import { claimedPagePath } from "~/modules/server-functions/page-path-header";
import type { RequestDescription } from "./RequestLog.server";

let moduleByHash: Map<string, string> | undefined;

/** The page path, kind and server function to log a server function call under, `null` for any other request. */
export function describe(request: Request): RequestDescription | null {
	const url = new URL(request.url);
	const functionId = calledServerFunctionId(url);
	if (!functionId) return null;

	const isQuery = request.method === "GET" || request.method === "HEAD";

	return {
		path: claimedPagePath(request) ?? url.pathname,
		kind: isQuery ? "data" : "action",
		serverFunction: serverFunctionName(functionId),
	};
}

/** E.g. `features/builds/api/build-queries#weaponBuilds`. */
function serverFunctionName(functionId: string) {
	// keys only, the modules are not loaded; read on first use, as the e2e process imports this outside Vite
	moduleByHash ??= new Map(
		Object.keys(import.meta.glob("/app/**/api/*.ts")).map((modulePath) => [
			xxHash32(modulePath.slice(1)).toString(16),
			modulePath.replace(/^\/app\//, "").replace(/\.ts$/, ""),
		]),
	);

	const [name, hash] = functionId.split("-");

	return `${moduleByHash.get(hash) ?? "unknown module"}#${name}`;
}

const PRIME32_1 = 2654435761;
const PRIME32_2 = 2246822519;
const PRIME32_3 = 3266489917;
const PRIME32_4 = 668265263;
const PRIME32_5 = 374761393;

/** The xxHash32 `@solidjs/vite-plugin` hashes module paths with (seed 0), ported from its source. */
function xxHash32(text: string) {
	const bytes = new TextEncoder().encode(text);
	let acc = PRIME32_5 & 0xffffffff;
	let offset = 0;

	if (bytes.length >= 16) {
		const lanes = [
			(PRIME32_1 + PRIME32_2) & 0xffffffff,
			PRIME32_2 & 0xffffffff,
			0,
			-PRIME32_1 & 0xffffffff,
		];
		const limit = bytes.length - 16;
		let lane = 0;
		for (offset = 0; (offset & 0xfffffff0) <= limit; offset += 4) {
			const low = bytes[offset] + (bytes[offset + 1] << 8);
			const high = bytes[offset + 2] + (bytes[offset + 3] << 8);
			const input = low * PRIME32_2 + ((high * PRIME32_2) << 16);
			let value = (lanes[lane] + input) & 0xffffffff;
			value = (value << 13) | (value >>> 19);
			lanes[lane] =
				((value & 0xffff) * PRIME32_1 + (((value >>> 16) * PRIME32_1) << 16)) &
				0xffffffff;
			lane = (lane + 1) & 3;
		}
		acc =
			(((lanes[0] << 1) | (lanes[0] >>> 31)) +
				((lanes[1] << 7) | (lanes[1] >>> 25)) +
				((lanes[2] << 12) | (lanes[2] >>> 20)) +
				((lanes[3] << 18) | (lanes[3] >>> 14))) &
			0xffffffff;
	}

	acc = (acc + bytes.length) & 0xffffffff;
	const limit = bytes.length - 4;
	for (; offset <= limit; offset += 4) {
		const low = bytes[offset] + (bytes[offset + 1] << 8);
		const high = bytes[offset + 2] + (bytes[offset + 3] << 8);
		const input = low * PRIME32_3 + ((high * PRIME32_3) << 16);
		acc = (acc + input) & 0xffffffff;
		acc = (acc << 17) | (acc >>> 15);
		acc =
			((acc & 0xffff) * PRIME32_4 + (((acc >>> 16) * PRIME32_4) << 16)) &
			0xffffffff;
	}
	for (; offset < bytes.length; ++offset) {
		acc += bytes[offset] * PRIME32_5;
		acc = (acc << 11) | (acc >>> 21);
		acc =
			((acc & 0xffff) * PRIME32_1 + (((acc >>> 16) * PRIME32_1) << 16)) &
			0xffffffff;
	}

	acc ^= acc >>> 15;
	acc =
		(((acc & 0xffff) * PRIME32_2) & 0xffffffff) +
		(((acc >>> 16) * PRIME32_2) << 16);
	acc ^= acc >>> 13;
	acc =
		(((acc & 0xffff) * PRIME32_3) & 0xffffffff) +
		(((acc >>> 16) * PRIME32_3) << 16);
	acc ^= acc >>> 16;

	return acc < 0 ? acc + 4294967296 : acc;
}
