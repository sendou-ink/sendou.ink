/**
 * The week the calendar page shows, Monday first, and the weeks its previous and next buttons move to. Days are
 * `DayMonthYear`s of the viewer's own calendar, so a week starts on their Monday wherever they are.
 */

import { addDays, addWeeks, startOfWeek, subWeeks } from "date-fns";
import {
	dayMonthYearToLocalDate,
	localDateToDayMonthYear,
} from "~/utils/dates";
import type { DayMonthYear } from "~/utils/schema";
import { DAYS_SHOWN_AT_A_TIME } from "../calendar-constants";

/** The days of the week `date` falls in (`shown`) and of the weeks before and after it, with `date` itself as `current`. */
export function around(date: DayMonthYear) {
	const anchor = dayMonthYearToLocalDate(date);
	const weekStart = startOfWeek(anchor, { weekStartsOn: 1 });

	return {
		previous: weekDays(subWeeks(weekStart, 1)),
		shown: weekDays(weekStart),
		next: weekDays(addWeeks(weekStart, 1)),
		current: localDateToDayMonthYear(anchor),
	};
}

function weekDays(weekStart: Date): Array<DayMonthYear> {
	return Array.from({ length: DAYS_SHOWN_AT_A_TIME }, (_, i) =>
		localDateToDayMonthYear(addDays(weekStart, i)),
	);
}
