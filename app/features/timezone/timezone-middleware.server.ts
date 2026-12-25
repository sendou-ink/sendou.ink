import type { MiddlewareFunction } from "~/utils/http";
import { resolvedTimezoneName, TIMEZONES } from "~/utils/timezones";
import { viewerTimezoneAsyncLocalStorage } from "./timezone-context.server";
import { viewerTimezoneFromCookieHeader } from "./timezone-cookie";

/** Reads the timezone cookie into request context for `getViewerTimezone`. */
export const timezoneMiddleware: MiddlewareFunction<Response> = (
	{ request },
	next,
) =>
	viewerTimezoneAsyncLocalStorage.run(
		{ timezone: viewerTimezone(request) },
		() => next(),
	);

/** The cookie's name as browsers spell it: `Intl` ignores letter case, and formatters are cached by name. */
function viewerTimezone(request: Request) {
	const timezone = viewerTimezoneFromCookieHeader(
		request.headers.get("Cookie"),
	);
	if (!timezone || TIMEZONES.includes(timezone)) return timezone;

	return resolvedTimezoneName(timezone);
}
