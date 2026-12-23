import type { StartMiddleware } from "@solidjs/vite-plugin";
import { PAGE_VIEW_HEADER } from "~/features/analytics/analytics-constants";
import { pageViewMiddleware } from "~/features/analytics/page-view-middleware.server";
import { devToolsServerHooks } from "~/features/dev-tools/dev-tools-server-hooks.server";
import { userMiddleware } from "./features/auth/core/user-middleware.server";
import { sessionIdMiddleware } from "./features/session-id/session-id-middleware.server";
import { timezoneMiddleware } from "./features/timezone/timezone-middleware.server";
import { cacheControlMiddleware } from "./glue/cache-control-middleware.server";
import { forwardedProtoMiddleware } from "./glue/forwarded-proto-middleware.server";
import { legacyReactClientMiddleware } from "./glue/legacy-react-client-middleware.server";
import { fromRouterMiddleware } from "./glue/middleware.server";
import {
	pagePatternOf,
	pageRouteMiddleware,
} from "./glue/page-middleware.server";
import { pageSubmissionMiddleware } from "./glue/page-submission.server";
import { compiledTranslationsMiddleware } from "./modules/i18n/compiled-translations-middleware.server";
import { i18nMiddleware } from "./modules/i18n/i18next.server";
import { redirectsMiddleware } from "./modules/redirects/redirects-middleware.server";
import { resourceRoutesMiddleware } from "./modules/resource-routes/resource-routes-middleware.server";
import { requestContextMiddleware } from "./utils/request-context-middleware.server";

export default [
	forwardedProtoMiddleware,
	legacyReactClientMiddleware,
	...(devToolsServerHooks
		? [fromRouterMiddleware(devToolsServerHooks.middleware)]
		: []),
	cacheControlMiddleware,
	fromRouterMiddleware(redirectsMiddleware),
	fromRouterMiddleware(requestContextMiddleware),
	fromRouterMiddleware(sessionIdMiddleware),
	fromRouterMiddleware(userMiddleware),
	pageViewOfPageMiddleware,
	fromRouterMiddleware(i18nMiddleware),
	compiledTranslationsMiddleware,
	fromRouterMiddleware(timezoneMiddleware),
	resourceRoutesMiddleware,
	pageSubmissionMiddleware,
	pageRouteMiddleware,
] satisfies StartMiddleware[];

/** `pageViewMiddleware` with the pattern of the page route the reported path matches, as React Router passed it. */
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
