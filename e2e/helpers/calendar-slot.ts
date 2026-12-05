import { addHours } from "date-fns";
import {
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
	localDateToDayMonthYear,
} from "~/utils/dates";

const HALF_HOUR_IN_SECONDS = 30 * 60;

/**
 * A start time at least `hoursFromNow` away and the day `/calendar` lists it under. The calendar shows
 * one Mon–Sun week and groups events to the closest half hour, so near midnight an event is listed on
 * the next day, on a Sunday in the next week: open the calendar at `day`, not at the current week.
 */
export function calendarSlot(hoursFromNow = 0) {
	const wanted = dateToDatabaseTimestamp(addHours(new Date(), hoursFromNow));
	const startTime =
		Math.ceil(wanted / HALF_HOUR_IN_SECONDS) * HALF_HOUR_IN_SECONDS;

	return {
		startTime,
		day: localDateToDayMonthYear(databaseTimestampToDate(startTime)),
	};
}
