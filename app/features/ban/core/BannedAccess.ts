/**
 * Where a user banned from the site may still go. Every other path sends them to the suspended page. They keep
 * the suspended page itself and logging in and out, and unless staff revoked it the site helpdesk with what its
 * pages load: the chat API (where only helpdesk threads open for them), live events and notifications.
 */
import {
	CHAT_ROOMS_DATA_ROUTE,
	HELPDESK_PAGE,
	LAYOUT_DATA_ROUTE,
	LOG_IN_URL,
	LOG_OUT_URL,
	NOTIFICATIONS_DATA_ROUTE,
	NOTIFICATIONS_MARK_AS_SEEN_ROUTE,
	NOTIFICATIONS_SUBSCRIBE_ROUTE,
	SUSPENDED_PAGE,
} from "~/utils/urls";

const ALWAYS_OPEN_PATHS = [
	SUSPENDED_PAGE,
	LOG_OUT_URL,
	LOG_IN_URL,
	"/auth/callback",
];

const HELPDESK_OPEN_PATHS = [
	HELPDESK_PAGE,
	CHAT_ROOMS_DATA_ROUTE,
	"/sse",
	NOTIFICATIONS_DATA_ROUTE,
	NOTIFICATIONS_MARK_AS_SEEN_ROUTE,
	NOTIFICATIONS_SUBSCRIBE_ROUTE,
	LAYOUT_DATA_ROUTE,
];

const HELPDESK_OPEN_PATH_PREFIXES = [
	`${HELPDESK_PAGE}/`,
	`${CHAT_ROOMS_DATA_ROUTE}/`,
];

const SSE_TOPICS_PATH = /^\/sse\/[^/]+\/topics$/;

/** Whether a banned user may open the path (React Router's normalized pathname, no `.data` suffix). */
export function isOpenPath(
	pathname: string,
	{ isHelpdeskRevoked }: { isHelpdeskRevoked: boolean },
): boolean {
	if (ALWAYS_OPEN_PATHS.includes(pathname)) return true;
	// needed for ban E2E tests
	if (pathname.startsWith("/auth/impersonate")) return true;
	if (isHelpdeskRevoked) return false;

	return (
		HELPDESK_OPEN_PATHS.includes(pathname) ||
		HELPDESK_OPEN_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix)) ||
		SSE_TOPICS_PATH.test(pathname)
	);
}
