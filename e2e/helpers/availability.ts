import * as R from "remeda";
import * as Availability from "~/features/availability/core/Availability";
import { MACHINE_TIMEZONE } from "./playwright";

/** The week `date` (default: now) falls in, as the test machine's timezone sees it. */
export function weekRange(date = Temporal.Now.instant()) {
	return Availability.weekRange(date, MACHINE_TIMEZONE);
}

/** The seven `YYYY-MM-DD` dates of the week `date` (default: now) falls in. */
export function weekDates(date = Temporal.Now.instant()) {
	const { startsAt } = weekRange(date);

	return R.range(0, 7).map((dayIndex) =>
		Availability.dateInTimezone(
			startsAt.add({ hours: 24 * dayIndex + 12 }),
			MACHINE_TIMEZONE,
		),
	);
}
