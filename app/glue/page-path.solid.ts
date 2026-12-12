/** Sends every server function call's page along (see `page-path-header.ts`): the page being navigated to while its loaders are read, the current one otherwise. */
import { configureServerFunctionsClient } from "@solidjs/web/server-functions";
import { encodePagePath, PAGE_PATH_HEADER } from "./page-path-header";

let navigationTarget: string | null = null;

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

/** Adds the page path header to server function calls. Call once on the client, before hydration. */
export function sendPagePathWithServerFunctionCalls() {
	configureServerFunctionsClient({
		prepareRequest: (init) => {
			const pagePath =
				navigationTarget ??
				`${window.location.pathname}${window.location.search}`;
			(init.headers as Record<string, string>)[PAGE_PATH_HEADER] =
				encodePagePath(pagePath);

			return init;
		},
	});
}
