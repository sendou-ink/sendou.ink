import * as R from "remeda";
import * as Availability from "~/features/availability/core/Availability";
import { MACHINE_TIMEZONE } from "./playwright";

/** The week `date` (default: now) falls in, as the test machine's timezone sees it. */
export function weekRange(date = Temporal.Now.instant()) {
	return Availability.weekRange(date, MACHINE_TIMEZONE);
}

/** The seven `YYYY-MM-DD` dates of the week `date` (default: now) falls in. */
export function weekDates(date = Temporal.Now.instant()) {
	const monday = weekRange(date)
		.startsAt.toZonedDateTimeISO(MACHINE_TIMEZONE)
		.toPlainDate();

	return R.range(0, 7).map((days) => monday.add({ days }).toString());
}
