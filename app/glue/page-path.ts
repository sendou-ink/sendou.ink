/**
 * Sends every server function call's page along (see `page-path-header.ts`): the page being navigated to
 * while its loaders are read, the current one otherwise. A loader read the server redirects to another
 * page (a layout sending a placeholder user's page to its results, the ban check sending every page to
 * `/suspended`) answered for its own page only, while the redirect's target may read the same cached
 * result (a root query's, a shared layout's): it is dropped and read again for the target.
 */
import { REVALIDATE_HEADER } from "@solidjs/web";
import {
	configureServerFunctionsClient,
	decodeRedirectHeaderValue,
	REDIRECT_HEADER,
} from "@solidjs/web/server-functions";
import { ROOT_QUERY_FUNCTIONS } from "~/features/layout/api/root-queries";
import { encodePagePath, PAGE_PATH_HEADER } from "./page-path-header";
import { reportIfStaleBuild } from "./stale-build";

let navigationTarget: string | null = null;
/** Loader or root query server function id → the name of the `query` caching it. */
const loaderQueryNames = new Map<string, string>();

/** Runs `load`, which starts server function calls synchronously, on behalf of the page at `pagePath`. */
export function loadForPage<T>(pagePath: string, load: () => T): T {
	const previous = navigationTarget;
	navigationTarget = pagePath;
	try {
		return load();
	} finally {
		navigationTarget = previous;
	}
}

/** Records that the `query` named `queryName` caches the loader server function `load`. */
export function registerLoaderQuery(load: unknown, queryName: string) {
	const id = (load as { id?: unknown } | undefined)?.id;
	if (typeof id === "string") loaderQueryNames.set(id, queryName);
}

/** Adds the page path header to server function calls and reports the ones refused as an older build's (`stale-build.ts`). Call once on the client, before hydration. */
export function sendPagePathWithServerFunctionCalls() {
	for (const { read, key } of ROOT_QUERY_FUNCTIONS) {
		registerLoaderQuery(read, key);
	}

	configureServerFunctionsClient({
		prepareRequest: (init) => {
			(init.headers as Record<string, string>)[PAGE_PATH_HEADER] =
				encodePagePath(currentPagePath());

			return init;
		},
		responseHandler: {
			capture: () => currentPagePath(),
			handle: (response, { id, context: pagePath }) => {
				reportIfStaleBuild(response);
				const queryName = loaderQueryNames.get(id);
				const target = decodeRedirectHeaderValue(
					response.headers.get(REDIRECT_HEADER),
				)?.url;
				if (!queryName || !target) return undefined;

				// the router follows the redirect without reading the body, which would keep the request open
				void response.arrayBuffer().catch(() => {});

				const headers = new Headers(response.headers);
				if (
					!headers.has(REVALIDATE_HEADER) &&
					// read again there, it would redirect again
					pathOf(target) !== pagePath
				) {
					// the router drops the matching keys before following the redirect and has their readers read again on it;
					// a key prefix, the route's every input: the router splits the value at commas, which the keys' JSON has
					headers.set(REVALIDATE_HEADER, `${queryName}[`);
				}

				return new Response(null, {
					status: response.status,
					statusText: response.statusText,
					headers,
				});
			},
		},
	});
}

function currentPagePath() {
	return (
		navigationTarget ?? `${window.location.pathname}${window.location.search}`
	);
}

function pathOf(url: string) {
	const parsed = new URL(url, window.location.href);

	return `${parsed.pathname}${parsed.search}`;
}
