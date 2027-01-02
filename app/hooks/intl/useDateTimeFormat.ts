import type { Accessor } from "solid-js";
import { LRUCache } from "~/modules/cache";
import { epochMilliseconds, type PointInTime } from "~/utils/dates";
import { useUserIntlPreference } from "./useUserIntlPreference";

/** Rendered (via `invisible`) while the viewer's time zone is unknown to reserve one text line without an empty box's baseline quirks. */
const SSR_PLACEHOLDER = "​";

/** Thin and narrow no-break spaces some ICU versions (Node's but not Chrome's) put around a range's dash or before AM/PM */
const ICU_SPACES_REGEX = /[  ]/g;

/** Calendar times are read as this zone's clock and formatted in it. */
const CALENDAR_TIME_ZONE = "UTC";

type MaybeAccessor<T> = T | Accessor<T>;

/** A date or clock time without a zone, formatted as the same one everywhere. */
type CalendarTime =
	| Temporal.PlainDate
	| Temporal.PlainDateTime
	| Temporal.PlainYearMonth;

export type FormattableTime = PointInTime | CalendarTime;

interface DateTimeFormatter {
	format: (time: FormattableTime) => string;
	formatRange: <T extends FormattableTime>(from: T, to: T) => string;
}

const SSR_FORMATTER: DateTimeFormatter = {
	format: () => SSR_PLACEHOLDER,
	formatRange: () => SSR_PLACEHOLDER,
};

/**
 * SSR-safe `Intl.DateTimeFormat` using `useUserIntlPreference`: the server renders the viewer's time zone and
 * language already, only on a device's very first visit the methods return a zero-width space placeholder until
 * hydration. Takes a `Date`, a database timestamp (`number`) or any Temporal type but `ZonedDateTime`.
 *
 * Pass `wallClock` for dates built from local date parts (`new Date(year, month, day)`, date-fns `startOfDay`) to
 * format them in the zone they were built in, the server's own on the server.
 *
 * `timeZone` is the zone instants are formatted in (`undefined` = the browser's own), for deciding e.g. whether
 * two of them fall on the same day the same way on the server: `time.toZonedDateTimeISO(timeZone ?? Temporal.Now.timeZoneId())`.
 *
 * `options` and `wallClock` may be accessors; `formatter`, `isLoaded` and `timeZone` are accessors.
 */
export function useDateTimeFormat(
	options: MaybeAccessor<Intl.DateTimeFormatOptions>,
	settings: { wallClock?: MaybeAccessor<boolean | undefined> } = {},
): {
	formatter: Accessor<DateTimeFormatter>;
	isLoaded: Accessor<boolean>;
	timeZone: Accessor<string | undefined>;
} {
	const { language, hourCycle, timeZone, isLoaded } = useUserIntlPreference();

	const resolvedOptions = () => access(options);
	const formatTimeZone = () =>
		resolvedOptions().timeZone ??
		(access(settings.wallClock) ? undefined : timeZone());

	// constructing an Intl.DateTimeFormat is expensive, so deferred to the first format call and cached
	const formatterFor = (time: FormattableTime) =>
		cachedDateTimeFormat(language(), {
			...resolvedOptions(),
			timeZone: isCalendarTime(time) ? CALENDAR_TIME_ZONE : formatTimeZone(),
			...(resolvedOptions().hour && hourCycle()
				? { hourCycle: hourCycle() }
				: {}),
		});

	const realFormatter: DateTimeFormatter = {
		// the same text on the server and in the browser, a difference fails hydration
		format: (time) =>
			formatterFor(time)
				.format(toEpochMilliseconds(time))
				.replace(ICU_SPACES_REGEX, " "),
		formatRange: (from, to) =>
			formatterFor(from)
				.formatRange(toEpochMilliseconds(from), toEpochMilliseconds(to))
				.replace(ICU_SPACES_REGEX, " "),
	};

	return {
		formatter: () => (isLoaded() ? realFormatter : SSR_FORMATTER),
		isLoaded,
		timeZone: formatTimeZone,
	};
}

export function isCalendarTime(time: FormattableTime): time is CalendarTime {
	return (
		time instanceof Temporal.PlainDateTime ||
		time instanceof Temporal.PlainDate ||
		time instanceof Temporal.PlainYearMonth
	);
}

// not handed to `Intl` as they are: with the polyfill it doesn't know them, and it refuses a `PlainYearMonth`
function toEpochMilliseconds(time: FormattableTime) {
	if (!isCalendarTime(time)) return epochMilliseconds(time);

	const dateOrDateTime =
		time instanceof Temporal.PlainYearMonth
			? time.toPlainDate({ day: 1 })
			: time;

	return dateOrDateTime.toZonedDateTime(CALENDAR_TIME_ZONE).epochMilliseconds;
}

function access<T>(value: MaybeAccessor<T>): T {
	return typeof value === "function" ? (value as Accessor<T>)() : value;
}

const dateTimeFormatCache = new LRUCache<string, Intl.DateTimeFormat>({
	max: 1000,
});

function cachedDateTimeFormat(
	language: string,
	options: Intl.DateTimeFormatOptions,
) {
	const key = `${language}\n${JSON.stringify(options)}`;
	let formatter = dateTimeFormatCache.get(key);
	if (!formatter) {
		formatter = new Intl.DateTimeFormat(language, options);
		dateTimeFormatCache.set(key, formatter);
	}

	return formatter;
}
