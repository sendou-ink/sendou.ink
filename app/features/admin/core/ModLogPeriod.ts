/**
 * The periods the mod log on `/admin` can be viewed by: the last 30 days, or one calendar month in
 * the viewer's time zone, identified by a `YYYY-MM` string.
 */

const LAST_DAYS = 30;

/** `YYYY-MM`, e.g. `2026-12`. */
export const MONTH_REGEXP = /^\d{4}-(0[1-9]|1[0-2])$/;

/** The time range of a month, or of the last 30 days when `month` is `null`. `end` is exclusive, `null` = up to now. */
export function range({
	month,
	now,
	timezone,
}: {
	month: string | null;
	now: Temporal.Instant;
	timezone: string;
}): { start: Temporal.Instant; end: Temporal.Instant | null } {
	if (month === null) {
		return { start: now.subtract({ hours: 24 * LAST_DAYS }), end: null };
	}

	const firstDay = Temporal.PlainYearMonth.from(month).toPlainDate({ day: 1 });

	return {
		start: firstDay.toZonedDateTime(timezone).toInstant(),
		end: firstDay.add({ months: 1 }).toZonedDateTime(timezone).toInstant(),
	};
}

/** Every month from the one `now` is in back to the one `earliest` is in, newest first. Just the current month without an `earliest`. */
export function months({
	earliest,
	now,
	timezone,
}: {
	earliest: Temporal.Instant | null;
	now: Temporal.Instant;
	timezone: string;
}): string[] {
	const current = monthOf(now, timezone);
	const first = earliest ? monthOf(earliest, timezone) : current;

	const result: string[] = [];
	for (
		let month = current;
		Temporal.PlainYearMonth.compare(month, first) >= 0;
		month = month.subtract({ months: 1 })
	) {
		result.push(month.toString());
	}

	return result;
}

function monthOf(time: Temporal.Instant, timezone: string) {
	return time.toZonedDateTimeISO(timezone).toPlainDate().toPlainYearMonth();
}
