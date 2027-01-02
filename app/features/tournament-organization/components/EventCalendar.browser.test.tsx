import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "~/utils/test-render";
import { EventCalendar } from "./EventCalendar";
import styles from "./EventCalendar.module.css";

describe("EventCalendar", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	test.each([
		{
			why: "west of UTC",
			now: "2026-11-17T20:00:00Z",
			timeZone: "America/Lima",
			expected: "17",
		},
		{
			why: "east of UTC",
			now: "2026-11-17T20:00:00Z",
			timeZone: "Africa/Cairo",
			expected: "17",
		},
		{
			why: "west of UTC on the last day of the month",
			now: "2026-12-01T02:00:00Z",
			timeZone: "America/Lima",
			expected: "30",
		},
	])(
		"highlights the visitor's current day as today $why",
		async ({ now, timeZone, expected }) => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date(now));
			vi.spyOn(Temporal.Now, "timeZoneId").mockReturnValue(timeZone);

			const screen = await renderNovember2026();

			await expect
				.poll(
					() =>
						screen.container.querySelector(`.${styles.calendarDayToday}`)
							?.textContent,
				)
				.toBe(expected);
		},
	);
});

function renderNovember2026() {
	return render(() => (
		<EventCalendar
			organizationSlug="test-org"
			month={10}
			year={2026}
			events={[]}
			fallbackLogoUrl="/logo.png"
		/>
	));
}
