/**
 * How far apart two timezones are by their local clock times right now, the distance LFG posts are
 * filtered and colored by. Compared on the clock rather than the UTC offset, so two timezones on
 * either side of the date line showing the same time are 0 hours apart, and resolved from the
 * current offsets, so daylight saving time is accounted for.
 */

import { TIMEZONES } from "~/utils/timezones";

/** Largest distance, in hours either way, counted as {@link closeness} `NEAR` and `MIDDLE`. */
const CLOSENESS_MAX_HOURS = { NEAR: 3, MIDDLE: 6 } as const;
const NANOSECONDS_IN_HOUR = 60 * 60 * 1_000_000_000;

/** Hours the local clock of `otherTimezone` is ahead of `timezone`'s, negative when behind, wrapped to [-12, 12]. */
export function hourDifference(timezone: string, otherTimezone: string) {
	const now = Temporal.Now.instant();

	return clockDifference(
		utcOffsetHours(timezone, now),
		utcOffsetHours(otherTimezone, now),
	);
}

export function timezonesWithin(timezone: string, maxHours: number) {
	const now = Temporal.Now.instant();
	const offset = utcOffsetHours(timezone, now);

	return TIMEZONES.filter(
		(otherTimezone) =>
			Math.abs(clockDifference(offset, utcOffsetHours(otherTimezone, now))) <=
			maxHours,
	);
}

/** How workable an {@link hourDifference} is for playing together: `NEAR` up to 3 hours either way, `MIDDLE` up to 6, `FAR` beyond. */
export function closeness(hours: number) {
	const distance = Math.abs(hours);

	if (distance <= CLOSENESS_MAX_HOURS.NEAR) return "NEAR";
	if (distance <= CLOSENESS_MAX_HOURS.MIDDLE) return "MIDDLE";
	return "FAR";
}

function utcOffsetHours(timeZone: string, now: Temporal.Instant) {
	return (
		now.toZonedDateTimeISO(timeZone).offsetNanoseconds / NANOSECONDS_IN_HOUR
	);
}

/** Wrapped to [-12, 12] so timezones across the date line compare by local clock time. */
function clockDifference(offset: number, otherOffset: number) {
	const difference = otherOffset - offset;

	return ((((difference + 12) % 24) + 24) % 24) - 12;
}
