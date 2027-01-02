import { describe, expect, test } from "vitest";
import * as CalendarWeek from "./CalendarWeek";

describe("CalendarWeek.around", () => {
	test("shows the week of the date, Monday to Sunday", () => {
		// a Wednesday
		const { shown } = weekAround("2026-12-02");

		expect(shown).toEqual([
			"2026-11-30",
			"2026-12-01",
			"2026-12-02",
			"2026-12-03",
			"2026-12-04",
			"2026-12-05",
			"2026-12-06",
		]);
	});

	test("a Sunday belongs to the week starting the Monday before it", () => {
		const { shown } = weekAround("2026-12-06");

		expect(shown[0]).toBe("2026-11-30");
		expect(shown.at(-1)).toBe("2026-12-06");
	});

	test("a Monday starts its own week", () => {
		expect(weekAround("2026-11-30").shown[0]).toBe("2026-11-30");
	});

	test("the previous and next weeks are the weeks right before and after", () => {
		const { previous, next } = weekAround("2026-12-02");

		expect(previous[0]).toBe("2026-11-23");
		expect(previous.at(-1)).toBe("2026-11-29");
		expect(next[0]).toBe("2026-12-07");
		expect(next.at(-1)).toBe("2026-12-13");
	});

	test("crosses the year boundary", () => {
		const { shown, next } = weekAround("2026-12-31");

		expect(shown[0]).toBe("2026-12-28");
		expect(shown.at(-1)).toBe("2027-01-03");
		expect(next[0]).toBe("2027-01-04");
	});
});

function weekAround(date: string) {
	const week = CalendarWeek.around(Temporal.PlainDate.from(date));

	return {
		previous: week.previous.map(String),
		shown: week.shown.map(String),
		next: week.next.map(String),
	};
}
