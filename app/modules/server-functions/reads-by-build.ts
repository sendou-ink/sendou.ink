/**
 * The browser caches the queries answered with a `Cache-Control` max-age by their URL, which is only the function's id
 * and its arguments. The build in the URL keeps a new one from reading the answer an older one cached, whose shape may
 * differ from what its code expects.
 */
import { configureServerFunctionsClient } from "@solidjs/web/server-functions";
import { GIT_COMMIT } from "~/utils/git-commit";

/** Has every query sent over HTTP name this build in its URL. Call once on the client, before hydration. */
export function readServerFunctionsByBuild() {
	if (!GIT_COMMIT) return;

	configureServerFunctionsClient({
		fetch: (url, init) =>
			fetch(init?.method === "GET" ? withBuild(String(url)) : url, init),
	});
}

function withBuild(url: string) {
	// without `args` the server would pass the function the search params as its argument
	const urlWithArgs = url.includes("?") ? url : `${url}?args=%5B%5D`;

	return `${urlWithArgs}&build=${GIT_COMMIT}`;
}
