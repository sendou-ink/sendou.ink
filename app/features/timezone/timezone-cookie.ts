import * as v from "valibot";
import { localTimeZone } from "~/utils/dates";
import { logger } from "~/utils/logger";

const COOKIE_NAME = "timezone";
const TEN_YEARS_IN_MS = 315_360_000_000;
const MAX_KNOWN_TIMEZONES = 1000;

/** Names that passed the check, which creates a formatter and runs on every request. */
const knownTimezones = new Set<string>();

/** A timezone name (e.g. `Europe/Helsinki`) the runtime knows. */
export const ianaTimezone = v.pipe(
	v.string(),
	v.maxLength(100),
	v.check((value) => {
		if (knownTimezones.has(value)) return true;

		try {
			Intl.DateTimeFormat("en-US", { timeZone: value });
			// names are case-insensitive: a client could send new spellings forever
			if (knownTimezones.size < MAX_KNOWN_TIMEZONES) knownTimezones.add(value);
			return true;
		} catch {
			return false;
		}
	}),
);

let cookieWritten: Promise<void> | null = null;

/**
 * No request header or client hint carries the timezone, so the browser writes it to a cookie for
 * the server. Written once per page load, resolves when it is in place.
 */
export function writeViewerTimezoneCookie() {
	cookieWritten ??= writeCookie();
	return cookieWritten;
}

/** Timezone written by {@link writeViewerTimezoneCookie}; `null` when missing or not a timezone. */
export function viewerTimezoneFromCookieHeader(
	header: string | null,
): string | null {
	const value = header
		?.split(";")
		.map((cookie) => cookie.trim())
		.find((cookie) => cookie.startsWith(`${COOKIE_NAME}=`))
		?.slice(COOKIE_NAME.length + 1);

	const parsed = v.safeParse(ianaTimezone, value);

	return parsed.success ? parsed.output : null;
}

async function writeCookie() {
	try {
		const timezone = localTimeZone();

		if (typeof cookieStore === "undefined") {
			// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is only available in WebKit from iOS/Safari 18.4; this fallback keeps older iPhones working
			document.cookie = `${COOKIE_NAME}=${timezone}; path=/; max-age=${
				TEN_YEARS_IN_MS / 1000
			}; samesite=lax`;
			return;
		}

		await cookieStore.set({
			name: COOKIE_NAME,
			value: timezone,
			path: "/",
			expires: Temporal.Now.instant().epochMilliseconds + TEN_YEARS_IN_MS,
			sameSite: "lax",
		});
	} catch (error) {
		logger.error("Failed to store the timezone cookie", error);
	}
}
