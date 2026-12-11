/**
 * Solid build only: a route's loader or action runs as a server function call (`/_server/<id>`) whose
 * URL says nothing about the page. Recovers what the React build's `.data` requests showed in the
 * requests log (the page path, data or action) plus the id of the route whose loader or action ran,
 * from the function id: `<export>-<xxHash32 of the remote module's path>`, as `@solidjs/vite-plugin` names it.
 */
import type { RequestDescription } from "./RequestLog.server";

const SERVER_FUNCTION_PATH_REGEX = /^\/_server\/(?:(?:data|live)\/)?([^/]+)$/;

// keys only, the modules are not loaded
const REMOTE_MODULE_PATHS = Object.keys(
	import.meta.glob("/app/**/*.remote.ts"),
);

let routeIdByHash: Map<string, string> | undefined;

/** The page path, kind and route id to log a server function call under, `null` for any other request. */
export function describe(request: Request): RequestDescription | null {
	const url = new URL(request.url);
	const functionId = url.pathname.match(SERVER_FUNCTION_PATH_REGEX)?.[1];
	if (!functionId) return null;

	const isAction = request.method !== "GET" && request.method !== "HEAD";

	return {
		path:
			(isAction ? refererPath(request) : loaderPagePath(url)) ?? url.pathname,
		kind: isAction ? "action" : "data",
		routeId: routeIdOf(decodeURIComponent(functionId)),
	};
}

function routeIdOf(functionId: string) {
	routeIdByHash ??= new Map(
		REMOTE_MODULE_PATHS.map((modulePath) => [
			xxHash32(modulePath.slice(1)).toString(16),
			routeIdOfRemoteModule(modulePath),
		]),
	);

	return routeIdByHash.get(functionId.split("-")[1] ?? "") ?? null;
}

/** `/app/features/builds/routes/builds.$slug.remote.ts` → `features/builds/routes/builds.$slug`, as `routes.ts` ids them. */
function routeIdOfRemoteModule(modulePath: string) {
	const id = modulePath.replace(/^\/app\//, "").replace(/\.remote\.ts$/, "");

	return id === "root" ? "root" : id;
}

/** A loader call's argument is its `RemoteLoaderInput`: the path the route matched and the search it reads. */
function loaderPagePath(url: URL) {
	try {
		// biome-ignore lint/plugin: the server function transport's own argument encoding, not a page's search params
		const [input] = JSON.parse(url.searchParams.get("args") ?? "[]") as [
			{ pathname?: unknown; search?: unknown }?,
		];
		if (typeof input?.pathname !== "string") return null;

		return `${input.pathname}${typeof input.search === "string" ? input.search : ""}`;
	} catch {
		return null;
	}
}

/** An action's input can be `FormData`, the page it was submitted from is the referer. */
function refererPath(request: Request) {
	const referer = request.headers.get("Referer");
	if (!referer) return null;

	const url = new URL(referer);
	return `${url.pathname}${url.search}`;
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
