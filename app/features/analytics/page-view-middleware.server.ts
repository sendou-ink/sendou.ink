import type { StartMiddleware } from "@solidjs/vite-plugin";
import { isbot } from "isbot";
import { getUserContext } from "~/features/auth/core/user-context.server";
import { pagePatternOf } from "~/modules/page-routes/page-middleware.server";
import { PAGE_VIEW_HEADER } from "./analytics-constants";
import * as DailyCounters from "./core/DailyCounters.server";

/**
 * Counts the page view the browser reports (`usePageViewReporting`) under the route pattern matched for its path,
 * e.g. `/u/:identifier/builds`, and answers it before any query runs. Reported by the browser rather than counted
 * from the page's own requests, as a client side navigation to a route with no query (or to a prefetched one)
 * sends none, while revalidations do. Bots are left out.
 */
export const pageViewMiddleware: StartMiddleware = ({ request }, next) => {
	if (request.method !== "GET" || !request.headers.has(PAGE_VIEW_HEADER)) {
		return next();
	}

	const userAgent = request.headers.get("user-agent");
	if (userAgent && !isbot(userAgent)) {
		const pattern = pagePatternOf(new URL(request.url).pathname);
		DailyCounters.increment(`page-views:${pattern}`);

		const { user } = getUserContext();
		if (user) DailyCounters.incrementUnique(`page-users:${pattern}`, user.id);
	}

	return new Response(null, {
		status: 204,
		headers: { "Cache-Control": "no-store" },
	});
};
