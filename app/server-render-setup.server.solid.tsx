import type { StartServerRenderSetup } from "@solidjs/vite-plugin";
import { ALWAYS_LOADED_NAMESPACES } from "~/modules/i18n/config";
import { getI18nInstance } from "~/modules/i18n/i18next.server";
import { loadAllDateFnsLocales } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { documentJsonPlugin } from "./glue/document-json.server";
import { routerContextOf } from "./glue/middleware.server";
import "./glue/request-locals";
import { rootInput, rootQuery } from "./glue/root-data.solid";
import { pageInfosMatching } from "./glue/route-match";
import type { RootLoaderData } from "./root-loader.server";
import { routes } from "./routes.solid";

const dateFnsLocalesLoaded = loadAllDateFnsLocales();

/**
 * Before rendering: the root data and the request's i18n instance for the app shell, and the matched
 * route modules loaded so their `handle` (breadcrumbs, namespaces…) is there synchronously.
 */
const serverRenderSetup: StartServerRenderSetup = async (event) => {
	await dateFnsLocalesLoaded;
	const url = new URL(event.request.url);
	(event as { hydrationPlugins?: unknown[] }).hydrationPlugins = [
		documentJsonPlugin,
	];

	const modules = await Promise.all(
		pageInfosMatching(routes, url.pathname).map((info) =>
			info.module?.preload(),
		),
	);

	event.locals.rootData = (await rootQuery(
		rootInput(url.search),
	)) as RootLoaderData;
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

function routeNamespaces(handle: SendouRouteHandle | undefined): string[] {
	const namespaces = handle?.i18n;
	if (!namespaces) return [];

	return typeof namespaces === "string" ? [namespaces] : [...namespaces];
}

export default serverRenderSetup;
