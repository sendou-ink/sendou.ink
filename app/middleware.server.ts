import type { StartMiddleware } from "@solidjs/vite-plugin";
import { devToolsServerHooks } from "~/features/dev-tools/dev-tools-server-hooks.server";
import { userMiddleware } from "./features/auth/core/user-middleware.server";
import { sessionIdMiddleware } from "./features/session-id/session-id-middleware.server";
import { timezoneMiddleware } from "./features/timezone/timezone-middleware.server";
import { cacheControlMiddleware } from "./glue/cache-control-middleware.server";
import { forwardedProtoMiddleware } from "./glue/forwarded-proto-middleware.server";
import { legacyReactClientMiddleware } from "./glue/legacy-react-client-middleware.server";
import { fromRouterMiddleware } from "./glue/middleware.server";
import { pageRouteMiddleware } from "./glue/page-middleware.server";
import { resourceRouteMiddleware } from "./glue/resource-routes.server";
import { compiledTranslationsMiddleware } from "./modules/i18n/compiled-translations-middleware.server";
import { i18nMiddleware } from "./modules/i18n/i18next.server";
import { redirectsMiddleware } from "./modules/redirects/redirects-middleware.server";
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
	fromRouterMiddleware(i18nMiddleware),
	compiledTranslationsMiddleware,
	fromRouterMiddleware(timezoneMiddleware),
	resourceRouteMiddleware,
	pageRouteMiddleware,
] satisfies StartMiddleware[];
