import { TZDate } from "@date-fns/tz";
import type { Locale } from "date-fns";
import {
	formatDistanceToNow as dateFnsFormatDistanceToNow,
	format,
} from "date-fns";
import { enUS } from "date-fns/locale/en-US";
import type { MonthYear } from "~/features/plus-voting/core";
import type { LanguageCode } from "~/modules/i18n/config";
import { logger } from "./logger";
import type { DayMonthYear } from "./schema";

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const HALF_MONTH_MS = 15 * DAY_MS;

// en-US ships with date-fns core as the default locale, so it costs no extra bytes
const LOCALE_LOADERS: Record<LanguageCode, () => Promise<Locale>> = {
	de: () => import("date-fns/locale/de").then((module) => module.de),
	en: () => Promise.resolve(enUS),
	"es-ES": () => import("date-fns/locale/es").then((module) => module.es),
	"es-US": () => import("date-fns/locale/es").then((module) => module.es),
	"fr-EU": () => import("date-fns/locale/fr").then((module) => module.fr),
	ja: () => import("date-fns/locale/ja").then((module) => module.ja),
	zh: () => import("date-fns/locale/zh-CN").then((module) => module.zhCN),
};

const loadedLocales = new Map<LanguageCode, Locale>();

/** Caches the date-fns locale for {@link formatDistanceToNow}; a load failure is logged and falls back to English. */
export async function loadDateFnsLocale(language: LanguageCode) {
	if (loadedLocales.has(language)) return;

	const loader = LOCALE_LOADERS[language];
	if (!loader) return;

	try {
		loadedLocales.set(language, await loader());
	} catch (error) {
		logger.warn(
			`Failed to load date-fns locale for language ${language}`,
			error,
		);
	}
}

/** Loads every date-fns locale (server only, bundle size irrelevant). */
export function loadAllDateFnsLocales() {
	return Promise.all(
		(Object.keys(LOCALE_LOADERS) as LanguageCode[]).map(loadDateFnsLocale),
	);
}

/** How long ago / until the date in the given language; falls back to English unless {@link loadDateFnsLocale} ran. */
export function formatDistanceToNow(
	date: Parameters<typeof dateFnsFormatDistanceToNow>[0],
	options: Omit<
		NonNullable<Parameters<typeof dateFnsFormatDistanceToNow>[1]>,
		"locale"
	> & { language: LanguageCode },
) {
	return dateFnsFormatDistanceToNow(date, {
		...options,
		locale: loadedLocales.get(options.language) ?? enUS,
	});
}

export function databaseTimestampToDate(timestamp: number) {
	return new Date(databaseTimestampToJavascriptTimestamp(timestamp));
}

export function databaseTimestampToJavascriptTimestamp(timestamp: number) {
	return timestamp * 1000;
}

export function dateToDatabaseTimestamp(date: Date) {
	return Math.floor(date.getTime() / 1000);
}

export function databaseTimestampNow() {
	return dateToDatabaseTimestamp(new Date());
}

/** Day/month/year to a Date at noon UTC. */
export function dayMonthYearToDate({ day, month, year }: DayMonthYear) {
	return new Date(Date.UTC(year, month, day, 12));
}

/** Day/month/year to a Date at local midnight. */
export function dayMonthYearToLocalDate({ day, month, year }: DayMonthYear) {
	return new Date(year, month, day);
}

/** The local calendar day of a Date as day/month/year. */
export function localDateToDayMonthYear(date: Date): DayMonthYear {
	return {
		day: date.getDate(),
		month: date.getMonth(),
		year: date.getFullYear(),
	};
}

/**
 * Zone a wall-clock time is held in: a `Date` whose UTC fields read the clock time. Unlike a local time `Date`, it
 * can hold any clock time, also one the browser's own zone skips (its spring-forward hour).
 */
export const WALL_CLOCK_TIME_ZONE = "UTC";

/**
 * The instant at which the clock in `timeZone` reads what `wallClock` (see {@link WALL_CLOCK_TIME_ZONE}) reads,
 * e.g. a "10:00" typed into a form turned into 10:00 at the venue.
 */
export function wallClockToInstant(wallClock: Date, timeZone: string) {
	return new Date(
		new TZDate(
			wallClock.getUTCFullYear(),
			wallClock.getUTCMonth(),
			wallClock.getUTCDate(),
			wallClock.getUTCHours(),
			wallClock.getUTCMinutes(),
			wallClock.getUTCSeconds(),
			wallClock.getUTCMilliseconds(),
			timeZone,
		).getTime(),
	);
}

/** Wall-clock time (see {@link WALL_CLOCK_TIME_ZONE}) the clock in `timeZone` reads at `instant`, the inverse of {@link wallClockToInstant}. */
export function instantToWallClock(instant: Date, timeZone: string) {
	const zoned = new TZDate(instant.getTime(), timeZone);

	return new Date(
		Date.UTC(
			zoned.getFullYear(),
			zoned.getMonth(),
			zoned.getDate(),
			zoned.getHours(),
			zoned.getMinutes(),
			zoned.getSeconds(),
			zoned.getMilliseconds(),
		),
	);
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

/** The browser's (or server's) own IANA zone. */
export function localTimeZone() {
	return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

const calendarDayFormatters = new Map<
	string | undefined,
	Intl.DateTimeFormat
>();

/** How many calendar days of the zone (the browser's or server's own by default) `date` is after `from`: 0 on the same day, 1 on the next. */
export function calendarDaysFrom(from: Date, date: Date, timeZone?: string) {
	return calendarDayNumber(date, timeZone) - calendarDayNumber(from, timeZone);
}

/** Days since the epoch of the date's calendar day in the zone. */
function calendarDayNumber(date: Date, timeZone: string | undefined) {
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

/** Day/month/year to a database timestamp, noon UTC. */
export function dayMonthYearToDatabaseTimestamp(args: DayMonthYear) {
	return dateToDatabaseTimestamp(dayMonthYearToDate(args));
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

/** The `yyyy-MM-dd` date `date` falls on in `timeZone`. */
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
	{ starts, ends }: { starts: Date; ends: Date },
): UtcOffsetPeriod[] {
	const offsetSecondsAt = (ms: number) =>
		-new TZDate(ms, timeZone).getTimezoneOffset() * 60;

	const periods = [
		{
			startsAt: Math.floor(starts.getTime() / 1000),
			offsetSeconds: offsetSecondsAt(starts.getTime()),
		},
	];
	for (
		let dayMs = starts.getTime() + DAY_MS;
		dayMs < ends.getTime() + DAY_MS;
		dayMs += DAY_MS
	) {
		const offsetSeconds = offsetSecondsAt(dayMs);
		if (offsetSeconds === periods[periods.length - 1].offsetSeconds) continue;

		let unchangedMs = dayMs - DAY_MS;
		let changedMs = dayMs;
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

/** Same as datesOfMonth but padded with nulls at the start so the month starts on a Monday */
export function nullPaddedDatesOfMonth({ month, year }: MonthYear) {
	const dates = datesOfMonth({ month, year });
	const firstDay = dates[0].getUTCDay();
	const nulls = Array.from(
		{ length: firstDay === 0 ? 6 : firstDay - 1 },
		() => null,
	);
	return [...nulls, ...dates];
}

function datesOfMonth({ month, year }: MonthYear) {
	const dates: Date[] = [];
	const date = new Date(Date.UTC(year, month, 1));
	while (date.getUTCMonth() === month) {
		dates.push(new Date(date));
		date.setUTCDate(date.getUTCDate() + 1);
	}
	return dates;
}
