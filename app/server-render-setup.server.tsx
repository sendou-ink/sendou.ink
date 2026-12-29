import type { RouteDefinition } from "@solidjs/router";
import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import { unique } from "remeda";
import { ALWAYS_PRELOADED_GAME_NAMESPACES } from "~/modules/i18n/config";
import { fallbackI18nInstance } from "~/modules/i18n/i18next.server";
import { loadAllDateFnsLocales } from "~/utils/dates";
import "./modules/i18n/request-locals";
import { routes } from "./modules/page-routes/file-routes";
import type { PageRouteInfo } from "./modules/page-routes/page";
import { plainJsonHydrationPlugin } from "./modules/server-functions/plain-json.server";
import { matchPattern } from "./utils/route-patterns";

const dateFnsLocalesLoaded = loadAllDateFnsLocales();

/**
 * Before rendering: the request's i18n instance for the app shell, and the matched
 * route modules loaded so their `breadcrumb` is there synchronously.
 */
const serverRenderSetup: StartServerRenderSetup = async (event) => {
	Object.assign(event, { hydrationPlugins: [plainJsonHydrationPlugin] });
	await dateFnsLocalesLoaded;
	const url = new URL(event.request.url);

	const pages = matchedPages(routes, url.pathname);
	await Promise.all(pages.map((page) => page.module?.preload()));

	event.locals.i18n ??= fallbackI18nInstance();
	event.locals.preloadedGameNamespaces = unique([
		...ALWAYS_PRELOADED_GAME_NAMESPACES,
		...pages.flatMap((page) => page.preloadGameNames ?? []),
	]);
};

/** Every page the path matches, the layouts it is below included. */
function matchedPages(
	definitions: RouteDefinition[],
	pathname: string,
): PageRouteInfo[] {
	return definitions.flatMap((definition) => {
		const info = definition.info?.page;
		const children = definition.children as RouteDefinition[] | undefined;
		const isMatch =
			info &&
			matchPattern(info.pattern, pathname, { asPrefix: Boolean(children) });

		return [
			...(isMatch ? [info] : []),
			...matchedPages(children ?? [], pathname),
		];
	});
}

export default serverRenderSetup;
