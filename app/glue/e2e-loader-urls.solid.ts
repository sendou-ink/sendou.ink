/**
 * `window.__e2eLoaderDataUrls(pathname)` for e2e tests: the URLs of the server function reads of a page's
 * loaders, the Solid build's counterpart of React Router's `.data` requests, which tests fetch directly
 * (e.g. to check a loader denies a viewer on its own, not only through the page).
 */
import { GET, serverFunctionUrl } from "@solidjs/web/server-functions";
import { leafPageMatch, pageInfosMatching } from "./route-match";
import { loaderInput } from "./route-table.solid";

/** Exposes `window.__e2eLoaderDataUrls(pathname)`: the loader read URL of every route on the path by route id. */
export function exposeLoaderDataUrlsToE2E() {
	(
		window as unknown as {
			__e2eLoaderDataUrls: (
				pathname: string,
			) => Promise<Record<string, string>>;
		}
	).__e2eLoaderDataUrls = async (pathname) => {
		// imported here: the route table imports this module's importer
		const { routes } = await import("~/routes.solid");
		const params = leafPageMatch(routes, pathname)?.params ?? {};

		const urls: Record<string, string> = {};
		for (const info of pageInfosMatching(routes, pathname)) {
			if (!info.load) continue;

			urls[info.id] = serverFunctionUrl(
				GET(info.load),
				loaderInput(info, params, pathname, ""),
			);
		}

		return urls;
	};
}
