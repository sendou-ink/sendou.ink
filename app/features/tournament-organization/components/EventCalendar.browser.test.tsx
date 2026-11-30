import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { EventCalendar } from "./EventCalendar";
import styles from "./EventCalendar.module.css";

const LOCAL_GETTERS = {
	getDate: "getUTCDate",
	getMonth: "getUTCMonth",
	getFullYear: "getUTCFullYear",
	getDay: "getUTCDay",
	getHours: "getUTCHours",
} as const;

describe("EventCalendar", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	test.each([
		{
			why: "west of UTC",
			now: "2026-11-17T20:00:00Z",
			utcOffsetHours: -5,
			expected: "17",
		},
		{
			why: "east of UTC",
			now: "2026-11-17T20:00:00Z",
			utcOffsetHours: 2,
			expected: "17",
		},
		{
			why: "west of UTC on the last day of the month",
			now: "2026-12-01T02:00:00Z",
			utcOffsetHours: -5,
			expected: "30",
		},
	])(
		"highlights the visitor's current day as today $why",
		async ({ now, utcOffsetHours, expected }) => {
			vi.useFakeTimers({ toFake: ["Date"] });
			vi.setSystemTime(new Date(now));
			mockLocalTimeZone(utcOffsetHours);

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

/** Makes the local time getters of `Date` answer as a browser in the given UTC offset would. */
function mockLocalTimeZone(utcOffsetHours: number) {
	for (const [localGetter, utcGetter] of Object.entries(LOCAL_GETTERS)) {
		vi.spyOn(Date.prototype, localGetter as "getDate").mockImplementation(
			function (this: Date) {
				const shifted = new Date(
					this.getTime() + utcOffsetHours * 60 * 60 * 1000,
				);

				return shifted[utcGetter]();
			},
		);
	}
}

function renderNovember2026() {
	const router = createMemoryRouter(
		[
			{
				path: "*",
				element: (
					<EventCalendar
						organizationSlug="test-org"
						month={10}
						year={2026}
						events={[]}
						fallbackLogoUrl="/logo.png"
					/>
				),
			},
		],
		{ initialEntries: ["/"] },
	);

	return render(<RouterProvider router={router} />);
}
