import type { StartMiddleware } from "@solidjs/vite-plugin";
import { pageViewMiddleware } from "~/features/analytics/page-view-middleware.server";
import { devToolsServerHooks } from "~/features/dev-tools/dev-tools-server-hooks.server";
import { userMiddleware } from "./features/auth/core/user-middleware.server";
import { sessionIdMiddleware } from "./features/session-id/session-id-middleware.server";
import { timezoneMiddleware } from "./features/timezone/timezone-middleware.server";
import { compiledTranslationsMiddleware } from "./modules/i18n/compiled-translations-middleware.server";
import { i18nMiddleware } from "./modules/i18n/i18next.server";
import { cacheControlMiddleware } from "./modules/middleware/cache-control-middleware.server";
import { forwardedProtoMiddleware } from "./modules/middleware/forwarded-proto-middleware.server";
import { missingAssetMiddleware } from "./modules/middleware/missing-asset-middleware.server";
import { serverFunctionRedirectMiddleware } from "./modules/middleware/server-function-redirect-middleware.server";
import { pageRouteMiddleware } from "./modules/page-routes/page-middleware.server";
import { redirectsMiddleware } from "./modules/redirects/redirects-middleware.server";
import { resourceRoutesMiddleware } from "./modules/resource-routes/resource-routes-middleware.server";

export default [
	missingAssetMiddleware,
	forwardedProtoMiddleware,
	...(devToolsServerHooks ? [devToolsServerHooks.middleware] : []),
	cacheControlMiddleware,
	serverFunctionRedirectMiddleware,
	redirectsMiddleware,
	sessionIdMiddleware,
	userMiddleware,
	pageViewMiddleware,
	i18nMiddleware,
	compiledTranslationsMiddleware,
	timezoneMiddleware,
	resourceRoutesMiddleware,
	pageRouteMiddleware,
] satisfies StartMiddleware[];
