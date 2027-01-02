/**
 * The week the calendar page shows, Monday first, and the weeks its previous and next buttons move to. Days are of
 * the viewer's own calendar, so a week starts on their Monday wherever they are.
 */

import { DAYS_SHOWN_AT_A_TIME } from "../calendar-constants";

export function around(date: Temporal.PlainDate) {
	const monday = date.subtract({ days: date.dayOfWeek - 1 });

	return {
		previous: weekDays(monday.subtract({ weeks: 1 })),
		shown: weekDays(monday),
		next: weekDays(monday.add({ weeks: 1 })),
	};
}

function weekDays(monday: Temporal.PlainDate) {
	return Array.from({ length: DAYS_SHOWN_AT_A_TIME }, (_, i) =>
		monday.add({ days: i }),
	);
}
