import type { StartMiddleware } from "@solidjs/vite-plugin";
import { PAGE_VIEW_HEADER } from "~/features/analytics/analytics-constants";
import { pageViewMiddleware } from "~/features/analytics/page-view-middleware.server";
import { devToolsServerHooks } from "~/features/dev-tools/dev-tools-server-hooks.server";
import { userMiddleware } from "./features/auth/core/user-middleware.server";
import { sessionIdMiddleware } from "./features/session-id/session-id-middleware.server";
import { timezoneMiddleware } from "./features/timezone/timezone-middleware.server";
import { compiledTranslationsMiddleware } from "./modules/i18n/compiled-translations-middleware.server";
import { i18nMiddleware } from "./modules/i18n/i18next.server";
import { cacheControlMiddleware } from "./modules/middleware/cache-control-middleware.server";
import { forwardedProtoMiddleware } from "./modules/middleware/forwarded-proto-middleware.server";
import { legacyReactClientMiddleware } from "./modules/middleware/legacy-react-client-middleware.server";
import { asStartMiddleware } from "./modules/middleware/start-middleware.server";
import {
	pagePatternOf,
	pageRouteMiddleware,
} from "./modules/page-routes/page-middleware.server";
import { redirectsMiddleware } from "./modules/redirects/redirects-middleware.server";
import { resourceRoutesMiddleware } from "./modules/resource-routes/resource-routes-middleware.server";
import { requestContextMiddleware } from "./utils/request-context-middleware.server";

export default [
	forwardedProtoMiddleware,
	legacyReactClientMiddleware,
	...(devToolsServerHooks
		? [asStartMiddleware(devToolsServerHooks.middleware)]
		: []),
	cacheControlMiddleware,
	asStartMiddleware(redirectsMiddleware),
	asStartMiddleware(requestContextMiddleware),
	asStartMiddleware(sessionIdMiddleware),
	asStartMiddleware(userMiddleware),
	pageViewOfPageMiddleware,
	asStartMiddleware(i18nMiddleware),
	compiledTranslationsMiddleware,
	asStartMiddleware(timezoneMiddleware),
	resourceRoutesMiddleware,
	pageRouteMiddleware,
] satisfies StartMiddleware[];

/** `pageViewMiddleware` with the pattern of the page route the reported path matches. */
async function pageViewOfPageMiddleware(
	...[event, next]: Parameters<StartMiddleware>
) {
	if (!event.request.headers.has(PAGE_VIEW_HEADER)) return next();

	const pattern = pagePatternOf(new URL(event.request.url).pathname);
	const response = await pageViewMiddleware(
		{ request: event.request, pattern } as Parameters<
			typeof pageViewMiddleware
		>[0],
		async () => (await next()) as Response,
	);

	return response ?? next();
}
