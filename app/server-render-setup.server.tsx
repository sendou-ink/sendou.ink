import type { RouteDefinition } from "@solidjs/router";
import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import { ALWAYS_LOADED_NAMESPACES } from "~/modules/i18n/config";
import { getI18nInstance } from "~/modules/i18n/i18next.server";
import { loadAllDateFnsLocales } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/remix.server";
import "./modules/i18n/request-locals";
import { routerContextOf } from "./modules/middleware/start-middleware.server";
import { routes } from "./modules/page-routes/file-routes";
import type { RouteModule } from "./modules/page-routes/page";
import { plainJsonHydrationPlugin } from "./modules/server-functions/plain-json.server";
import { matchPattern } from "./utils/route-patterns";

const dateFnsLocalesLoaded = loadAllDateFnsLocales();

/**
 * Before rendering: the request's i18n instance for the app shell, and the matched
 * route modules loaded so their `handle` (breadcrumbs, namespaces…) is there synchronously.
 */
const serverRenderSetup: StartServerRenderSetup = async (event) => {
	Object.assign(event, { hydrationPlugins: [plainJsonHydrationPlugin] });
	await dateFnsLocalesLoaded;
	const url = new URL(event.request.url);

	const modules = await Promise.all(
		modulesOfMatchedPages(routes, url.pathname),
	);

	event.locals.i18n = getI18nInstance(routerContextOf(event));
	event.locals.i18nNamespaces = [
		...new Set([
			...ALWAYS_LOADED_NAMESPACES,
			...modules.flatMap((module) =>
				routeNamespaces(module?.handle as SendouRouteHandle | undefined),
			),
		]),
	];
};

/** The loads of the route module of every page the path matches, the layouts it is below included. */
function modulesOfMatchedPages(
	definitions: RouteDefinition[],
	pathname: string,
): Array<Promise<RouteModule> | undefined> {
	return definitions.flatMap((definition) => {
		const info = definition.info?.page;
		const children = definition.children as RouteDefinition[] | undefined;
		const isMatch =
			info &&
			matchPattern(info.pattern, pathname, { asPrefix: Boolean(children) });

		return [
			...(isMatch ? [info.module?.preload()] : []),
			...modulesOfMatchedPages(children ?? [], pathname),
		];
	});
}

function routeNamespaces(handle: SendouRouteHandle | undefined): string[] {
	const namespaces = handle?.i18n;
	if (!namespaces) return [];

	return typeof namespaces === "string" ? [namespaces] : [...namespaces];
}

export default serverRenderSetup;
