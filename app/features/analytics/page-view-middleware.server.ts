import { isbot } from "isbot";
import type { MiddlewareFunction } from "react-router";
import { getUserContext } from "~/features/auth/core/user-context.server";
import { PAGE_VIEW_HEADER } from "./analytics-constants";
import * as DailyCounters from "./core/DailyCounters.server";

/**
 * Counts the page view the browser reports (`usePageViewReporting`) under the route pattern matched for its path,
 * e.g. `/u/:identifier/builds`, and answers it before any loader runs. Reported by the browser rather than counted
 * from the page's own requests, as a client side navigation to a route with no server loader (or to a prefetched one)
 * sends none, while revalidations do. Bots are left out.
 */
export const pageViewMiddleware: MiddlewareFunction<Response> = (
	{ request, pattern },
	next,
) => {
	if (request.method !== "GET" || !request.headers.has(PAGE_VIEW_HEADER)) {
		return next();
	}

	const userAgent = request.headers.get("user-agent");
	if (userAgent && !isbot(userAgent)) {
		DailyCounters.increment(`page-views:${pattern}`);

		const { user } = getUserContext();
		if (user) DailyCounters.incrementUnique(`page-users:${pattern}`, user.id);
	}

	return new Response(null, {
		status: 204,
		headers: { "Cache-Control": "no-store" },
	});
};
