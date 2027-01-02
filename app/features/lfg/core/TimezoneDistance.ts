/**
 * How far apart two timezones are by their local clock times right now, the distance LFG posts are
 * filtered and colored by. Compared on the clock rather than the UTC offset, so two timezones on
 * either side of the date line showing the same time are 0 hours apart, and resolved from the
 * current offsets, so daylight saving time is accounted for.
 */

import { TIMEZONES } from "~/utils/timezones";

/** Largest distance, in hours either way, counted as {@link closeness} `NEAR` and `MIDDLE`. */
const CLOSENESS_MAX_HOURS = { NEAR: 3, MIDDLE: 6 } as const;
const QUARTER_HOUR_IN_MS = 15 * 60 * 1000;
const NANOSECONDS_IN_MINUTE = 60 * 1_000_000_000;

// offsets change only at DST transitions, which happen on a quarter hour in UTC (e.g. Adelaide at :30)
const offsetsThisQuarterHour = new Map<
	string,
	{ quarterHour: number; offset: number }
>();

/** Hours the local clock of `otherTimezone` is ahead of `timezone`'s, negative when behind, wrapped to [-12, 12]. */
export function hourDifference(timezone: string, otherTimezone: string) {
	const rawDifference =
		(getTimezoneOffset(timezone) - getTimezoneOffset(otherTimezone)) / 60;

	// wrap to [-12, 12] so timezones across the date line compare by local clock time
	return ((((rawDifference + 12) % 24) + 24) % 24) - 12;
}

export function timezonesWithin(timezone: string, maxHours: number) {
	return TIMEZONES.filter(
		(otherTimezone) =>
			Math.abs(hourDifference(timezone, otherTimezone)) <= maxHours,
	);
}

/** How workable an {@link hourDifference} is for playing together: `NEAR` up to 3 hours either way, `MIDDLE` up to 6, `FAR` beyond. */
export function closeness(hours: number) {
	const distance = Math.abs(hours);

	if (distance <= CLOSENESS_MAX_HOURS.NEAR) return "NEAR";
	if (distance <= CLOSENESS_MAX_HOURS.MIDDLE) return "MIDDLE";
	return "FAR";
}

function getTimezoneOffset(timeZone: string) {
	const now = Temporal.Now.instant();
	const quarterHour = Math.floor(now.epochMilliseconds / QUARTER_HOUR_IN_MS);

	const cached = offsetsThisQuarterHour.get(timeZone);
	if (cached?.quarterHour === quarterHour) return cached.offset;

	// minutes, positive West of GMT (opposite of ISO 8601)
	const offset =
		-now.toZonedDateTimeISO(timeZone).offsetNanoseconds / NANOSECONDS_IN_MINUTE;
	offsetsThisQuarterHour.set(timeZone, { quarterHour, offset });

	return offset;
}
