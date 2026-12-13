/**
 * The periods the mod log on `/admin` can be viewed by: the last 30 days, or one calendar month in
 * the viewer's time zone, identified by a `YYYY-MM` string.
 */

import { TZDate } from "@date-fns/tz";
import { addMonths, startOfMonth, subDays } from "date-fns";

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
	now: Date;
	timezone: string;
}): { start: Date; end: Date | null } {
	if (month === null) {
		return { start: subDays(now, LAST_DAYS), end: null };
	}

	const [year, monthNumber] = month.split("-").map(Number);
	const start = new TZDate(year, monthNumber - 1, 1, timezone);

	return {
		start: new Date(start.getTime()),
		end: new Date(addMonths(start, 1).getTime()),
	};
}

/** Every month from the one `now` is in back to the one `earliest` is in, newest first. Just the current month without an `earliest`. */
export function months({
	earliest,
	now,
	timezone,
}: {
	earliest: Date | null;
	now: Date;
	timezone: string;
}): string[] {
	const current = startOfMonth(new TZDate(now, timezone));
	const first = earliest
		? startOfMonth(new TZDate(earliest, timezone))
		: current;

	const result: string[] = [];
	for (
		let month = current;
		month.getTime() >= first.getTime();
		month = addMonths(month, -1)
	) {
		result.push(toMonthString(month));
	}

	return result;
}

function toMonthString(date: TZDate) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}
