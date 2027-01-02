import type { LanguageCode } from "~/modules/i18n/config";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const AVERAGE_MONTH_DAYS = 30.44;
const AVERAGE_YEAR_DAYS = 365.25;

/** A point in time. A `number` is a database timestamp. */
export type PointInTime = number | Temporal.Instant;

export function epochMilliseconds(time: PointInTime) {
	return typeof time === "number" ? time * 1000 : time.epochMilliseconds;
}

/** For the `datetime` attribute, e.g. "2027-01-15T12:30:00.000Z". */
export function isoString(time: PointInTime) {
	return Temporal.Instant.fromEpochMilliseconds(
		epochMilliseconds(time),
	).toString({ smallestUnit: "millisecond" });
}

const relativeTimeFormats = new Map<LanguageCode, Intl.RelativeTimeFormat>();

/**
 * Time between now and `time` to the nearest whole unit: "2 hours", or with `addSuffix` "2 hours ago" / "in 2 hours".
 * The first half a minute is "now" with the suffix, "1 minute" without.
 */
export function formatDistanceToNow(
	time: PointInTime,
	{
		language,
		addSuffix = false,
	}: { language: LanguageCode; addSuffix?: boolean },
) {
	const msFromNow =
		epochMilliseconds(time) - Temporal.Now.instant().epochMilliseconds;
	const { amount, unit } = distanceInUnit(Math.abs(msFromNow));

	if (!addSuffix) {
		return new Intl.NumberFormat(language, {
			style: "unit",
			unit,
			unitDisplay: "long",
		}).format(Math.max(amount, 1));
	}

	if (amount === 0) {
		return new Intl.RelativeTimeFormat(language, { numeric: "auto" }).format(
			0,
			"second",
		);
	}

	let relativeTimeFormat = relativeTimeFormats.get(language);
	if (!relativeTimeFormat) {
		relativeTimeFormat = new Intl.RelativeTimeFormat(language);
		relativeTimeFormats.set(language, relativeTimeFormat);
	}

	return relativeTimeFormat.format(msFromNow < 0 ? -amount : amount, unit);
}

function distanceInUnit(ms: number): {
	amount: number;
	unit: "minute" | "hour" | "day" | "month" | "year";
} {
	const minutes = Math.round(ms / MINUTE_MS);
	if (minutes < 60) return { amount: minutes, unit: "minute" };

	const hours = Math.round(ms / HOUR_MS);
	if (hours < 24) return { amount: hours, unit: "hour" };

	const days = Math.round(ms / DAY_MS);
	if (days < 30) return { amount: days, unit: "day" };

	const months = Math.round(days / AVERAGE_MONTH_DAYS);
	if (months < 12) return { amount: months, unit: "month" };

	return { amount: Math.round(days / AVERAGE_YEAR_DAYS), unit: "year" };
}

/** The time `duration` before now. Its days are 24 hours and its months those of UTC's calendar. */
export function timeAgo(duration: Temporal.DurationLike) {
	return Temporal.Now.zonedDateTimeISO("UTC").subtract(duration).toInstant();
}

/** The time `duration` from now. Its days are 24 hours and its months those of UTC's calendar. */
export function timeFromNow(duration: Temporal.DurationLike) {
	return Temporal.Now.zonedDateTimeISO("UTC").add(duration).toInstant();
}

export function earliest(...times: [Temporal.Instant, ...Temporal.Instant[]]) {
	return times.reduce((a, b) => (Temporal.Instant.compare(b, a) < 0 ? b : a));
}

export function latest(...times: [Temporal.Instant, ...Temporal.Instant[]]) {
	return times.reduce((a, b) => (Temporal.Instant.compare(b, a) > 0 ? b : a));
}

export function minutesToMilliseconds(minutes: number) {
	return Math.trunc(minutes * MINUTE_MS);
}

export function hoursToMilliseconds(hours: number) {
	return Math.trunc(hours * HOUR_MS);
}

/** Whole minutes from `from` to `to`, rounded towards zero. Negative when `to` comes first. */
export function minutesBetween(from: Temporal.Instant, to: Temporal.Instant) {
	return from.until(to, { largestUnit: "minute", smallestUnit: "minute" })
		.minutes;
}

/** Whole seconds from `from` to `to`, rounded towards zero. Negative when `to` comes first. */
export function secondsBetween(from: Temporal.Instant, to: Temporal.Instant) {
	return from.until(to, { largestUnit: "second", smallestUnit: "second" })
		.seconds;
}

/** Now rounded up to the full hour on the browser's (or server's) clock. */
export function nextFullHour() {
	return Temporal.Now.zonedDateTimeISO()
		.round({ smallestUnit: "hour", roundingMode: "ceil" })
		.toInstant();
}

/**
 * Whether two zones read the same clock all through the year from `from`, e.g. aliases ("Asia/Calcutta" and
 * "Asia/Kolkata") or neighbours ("Europe/Berlin" and "Europe/Stockholm"). Compared twice a month.
 */
export function zonesReadSameClock(
	a: string,
	b: string,
	from = Temporal.Now.instant(),
) {
	if (a === b) return true;

	for (let idx = 0; idx <= 24; idx++) {
		const instant = from.add({ hours: idx * 15 * 24 });
		if (
			instant.toZonedDateTimeISO(a).offsetNanoseconds !==
			instant.toZonedDateTimeISO(b).offsetNanoseconds
		) {
			return false;
		}
	}

	return true;
}

/** The browser's zone (on the server its own). UTC when that is unknown: Chrome then reports `Etc/Unknown`, which throws when used. */
export function localTimeZone() {
	const timeZone = Temporal.Now.timeZoneId();

	return isUsableTimeZone(timeZone) ? timeZone : "UTC";
}

let lastUsableTimeZone: string | null = null;

function isUsableTimeZone(timeZone: string) {
	if (timeZone === lastUsableTimeZone) return true;

	try {
		Intl.DateTimeFormat("en-US", { timeZone });
		lastUsableTimeZone = timeZone;
		return true;
	} catch {
		return false;
	}
}

/** How many calendar days of the zone `time` is after `from`: 0 on the same day, 1 on the next. */
export function calendarDaysFrom(
	from: Temporal.Instant,
	time: Temporal.Instant,
	timeZone: string,
) {
	const dayOf = (instant: Temporal.Instant) =>
		instant.toZonedDateTimeISO(timeZone).toPlainDate();

	return dayOf(from).until(dayOf(time)).days;
}

/**
 * UTC range of an ISO week: its Monday to the next Monday.
 */
export function weekNumberToDateRange({
	week,
	year,
}: {
	week: number;
	year: number;
}) {
	// January 4th is always in the first week
	const dayOfFirstWeek = Temporal.ZonedDateTime.from({
		year,
		month: 1,
		day: 4,
		timeZone: "UTC",
	});
	const startsAt = dayOfFirstWeek
		.subtract({ days: dayOfFirstWeek.dayOfWeek - 1 })
		.add({ weeks: week - 1 });

	return {
		startsAt: startsAt.toInstant(),
		endsAt: startsAt.add({ weeks: 1 }).toInstant(),
	};
}

export interface UtcOffsetPeriod {
	/** Unix timestamp (seconds) the offset takes effect at */
	startsAt: number;
	offsetSeconds: number;
}

/** The UTC offsets `timeZone` uses from `starts` to `ends`, the first one already in effect at `starts`. */
export function utcOffsetPeriods(
	timeZone: string,
	{ starts, ends }: { starts: Temporal.Instant; ends: Temporal.Instant },
): UtcOffsetPeriod[] {
	const periods: UtcOffsetPeriod[] = [];

	let periodStart: Temporal.ZonedDateTime | null =
		starts.toZonedDateTimeISO(timeZone);
	while (
		periodStart &&
		periodStart.epochMilliseconds <= ends.epochMilliseconds
	) {
		periods.push({
			startsAt: Math.floor(periodStart.epochMilliseconds / 1000),
			offsetSeconds: periodStart.offsetNanoseconds / 1_000_000_000,
		});
		periodStart = periodStart.getTimeZoneTransition("next");
	}

	return periods;
}

/** The days of the month, padded with nulls at the start so the month starts on a Monday. */
export function nullPaddedDatesOfMonth(month: Temporal.PlainYearMonth) {
	const firstDay = month.toPlainDate({ day: 1 });
	const nulls = Array.from({ length: firstDay.dayOfWeek - 1 }, () => null);
	const dates = Array.from({ length: month.daysInMonth }, (_, i) =>
		firstDay.add({ days: i }),
	);

	return [...nulls, ...dates];
}
