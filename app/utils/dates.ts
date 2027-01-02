import { TZDate, tzOffset } from "@date-fns/tz";
import { format } from "date-fns";
import type { LanguageCode } from "~/modules/i18n/config";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;
const HALF_MONTH_MS = 15 * DAY_MS;

const AVERAGE_MONTH_DAYS = 30.44;
const AVERAGE_YEAR_DAYS = 365.25;

/** A point in time. A `number` is a database timestamp. */
export type PointInTime = Date | number | Temporal.Instant;

export function epochMilliseconds(time: PointInTime) {
	if (typeof time === "number") {
		return databaseTimestampToJavascriptTimestamp(time);
	}

	return time instanceof Date ? time.getTime() : time.epochMilliseconds;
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
	const msFromNow = epochMilliseconds(time) - Date.now();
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

export function databaseTimestampToInstant(timestamp: number) {
	return Temporal.Instant.fromEpochMilliseconds(
		databaseTimestampToJavascriptTimestamp(timestamp),
	);
}

export function isBefore(time: Temporal.Instant, other: Temporal.Instant) {
	return Temporal.Instant.compare(time, other) < 0;
}

export function isAfter(time: Temporal.Instant, other: Temporal.Instant) {
	return Temporal.Instant.compare(time, other) > 0;
}

export function isPast(time: Temporal.Instant) {
	return isBefore(time, Temporal.Now.instant());
}

export function earliest(...times: [Temporal.Instant, ...Temporal.Instant[]]) {
	return times.reduce((a, b) => (isBefore(b, a) ? b : a));
}

export function latest(...times: [Temporal.Instant, ...Temporal.Instant[]]) {
	return times.reduce((a, b) => (isAfter(b, a) ? b : a));
}

/** Counted in 24-hour steps. */
export function daysAgo(days: number) {
	return Temporal.Now.instant().subtract({ hours: 24 * days });
}

/** The same day of an earlier month (UTC), or that month's last day. */
export function monthsAgo(months: number) {
	return Temporal.Now.zonedDateTimeISO("UTC").subtract({ months }).toInstant();
}

/** Now rounded up to the full hour on the browser's (or server's) clock. */
export function nextFullHour() {
	return Temporal.Now.zonedDateTimeISO()
		.round({ smallestUnit: "hour", roundingMode: "ceil" })
		.toInstant();
}

/** For code that still takes a `Date`. */
export function instantToDate(time: Temporal.Instant) {
	return new Date(time.epochMilliseconds);
}

export function databaseTimestampToDate(timestamp: number) {
	return new Date(databaseTimestampToJavascriptTimestamp(timestamp));
}

function databaseTimestampToJavascriptTimestamp(timestamp: number) {
	return timestamp * 1000;
}

export function dateToDatabaseTimestamp(date: Date) {
	return Math.floor(date.getTime() / 1000);
}

export function databaseTimestampNow() {
	return dateToDatabaseTimestamp(new Date());
}

/**
 * Whether two zones read the same clock all through the year from `from`, e.g. aliases ("Asia/Calcutta" and
 * "Asia/Kolkata") or neighbours ("Europe/Berlin" and "Europe/Stockholm"). Compared twice a month.
 */
export function zonesReadSameClock(a: string, b: string, from = new Date()) {
	if (a === b) return true;

	for (let idx = 0; idx <= 24; idx++) {
		const instant = from.getTime() + idx * HALF_MONTH_MS;
		if (
			new TZDate(instant, a).getTimezoneOffset() !==
			new TZDate(instant, b).getTimezoneOffset()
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

const calendarDayFormatters = new Map<string, Intl.DateTimeFormat>();

/** How many calendar days of the zone `date` is after `from`: 0 on the same day, 1 on the next. */
export function calendarDaysFrom(from: Date, date: Date, timeZone: string) {
	return calendarDayNumber(date, timeZone) - calendarDayNumber(from, timeZone);
}

/** Days since the epoch of the date's calendar day in the zone. */
function calendarDayNumber(date: Date, timeZone: string) {
	let formatter = calendarDayFormatters.get(timeZone);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat("en-US", {
			timeZone,
			year: "numeric",
			month: "numeric",
			day: "numeric",
		});
		calendarDayFormatters.set(timeZone, formatter);
	}
	const [month, day, year] = formatter.format(date).split("/").map(Number);

	return Date.UTC(year, month - 1, day) / DAY_MS;
}

// https://stackoverflow.com/a/71336659
/** @internal */
export function weekNumberToDate({
	week,
	year,
}: {
	week: number;
	year: number;
}) {
	const result = new Date(Date.UTC(year, 0, 4));

	result.setUTCDate(
		result.getUTCDate() - (result.getUTCDay() || 7) + 1 + 7 * (week - 1),
	);
	return result;
}

/**
 * UTC range of an ISO week: its Monday to the next Monday. UTC arithmetic keeps the span exactly
 * 7×24h regardless of server timezone or DST.
 */
export function weekNumberToDateRange({
	week,
	year,
}: {
	week: number;
	year: number;
}) {
	const startTime = weekNumberToDate({ week, year });

	const endTime = new Date(startTime);
	endTime.setUTCDate(endTime.getUTCDate() + 7);

	return { startTime, endTime };
}

export function dateToYYYYMMDD(date: Date) {
	return date.toISOString().split("T")[0];
}

export function dateToYYYYMMDDInTimeZone(date: Date, timeZone: string) {
	return format(new TZDate(date.getTime(), timeZone), "yyyy-MM-dd");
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
	const offsetSecondsAt = (ms: number) => tzOffset(timeZone, new Date(ms)) * 60;

	const periods = [
		{
			startsAt: Math.floor(starts.epochMilliseconds / 1000),
			offsetSeconds: offsetSecondsAt(starts.epochMilliseconds),
		},
	];
	// no zone changes its offset twice within a week
	for (
		let weekStartMs = starts.epochMilliseconds;
		weekStartMs < ends.epochMilliseconds;
		weekStartMs += WEEK_MS
	) {
		const weekEndMs = Math.min(weekStartMs + WEEK_MS, ends.epochMilliseconds);
		const offsetSeconds = offsetSecondsAt(weekEndMs);
		if (offsetSeconds === periods[periods.length - 1].offsetSeconds) continue;

		let unchangedMs = weekStartMs;
		let changedMs = weekEndMs;
		while (changedMs - unchangedMs > MINUTE_MS) {
			const middleMs = Math.floor((unchangedMs + changedMs) / 2);
			if (offsetSecondsAt(middleMs) === offsetSeconds) {
				changedMs = middleMs;
			} else {
				unchangedMs = middleMs;
			}
		}

		periods.push({
			startsAt: Math.floor(changedMs / MINUTE_MS) * 60,
			offsetSeconds,
		});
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
