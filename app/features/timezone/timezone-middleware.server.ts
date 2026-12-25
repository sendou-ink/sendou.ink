import type { MiddlewareFunction } from "~/utils/http";
import { resolvedTimezoneName, TIMEZONES } from "~/utils/timezones";
import { viewerTimezoneAsyncLocalStorage } from "./timezone-context.server";
import { viewerTimezoneFromCookieHeader } from "./timezone-cookie";

/** Every name browsers report: some the one listed, others an older one the runtime uses too (`Asia/Calcutta`). */
const REPORTED_TIMEZONES = new Set([
	...TIMEZONES,
	...Intl.supportedValuesOf("timeZone"),
]);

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
	if (!timezone || REPORTED_TIMEZONES.has(timezone)) return timezone;

	return resolvedTimezoneName(timezone);
}
