/**
 * A start time at least `hoursFromNow` away and the day `/calendar` lists it under. The calendar shows
 * one Mon–Sun week and groups events to the closest half hour, so near midnight an event is listed on
 * the next day, on a Sunday in the next week: open the calendar at `day`, not at the current week.
 */
export function calendarSlot(hoursFromNow = 0) {
	const startTime = Temporal.Now.instant().add({ hours: hoursFromNow }).round({
		smallestUnit: "minute",
		roundingIncrement: 30,
		roundingMode: "ceil",
	});

	return { startTime, day: localDay(startTime) };
}

/** The day of the time on the test machine's clock. */
export function localDay(time: Temporal.Instant) {
	return time.toZonedDateTimeISO(Temporal.Now.timeZoneId()).toPlainDate();
}
