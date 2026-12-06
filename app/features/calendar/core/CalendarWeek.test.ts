import { describe, expect, test } from "vitest";
import * as CalendarWeek from "./CalendarWeek";

describe("CalendarWeek.around", () => {
	test("shows the week of the date, Monday to Sunday", () => {
		// Wednesday 2026-12-02 (months are 0-based)
		const { shown } = CalendarWeek.around({ day: 2, month: 11, year: 2026 });

		expect(shown).toEqual([
			{ day: 30, month: 10, year: 2026 },
			{ day: 1, month: 11, year: 2026 },
			{ day: 2, month: 11, year: 2026 },
			{ day: 3, month: 11, year: 2026 },
			{ day: 4, month: 11, year: 2026 },
			{ day: 5, month: 11, year: 2026 },
			{ day: 6, month: 11, year: 2026 },
		]);
	});

	test("a Sunday belongs to the week starting the Monday before it", () => {
		const { shown } = CalendarWeek.around({ day: 6, month: 11, year: 2026 });

		expect(shown[0]).toEqual({ day: 30, month: 10, year: 2026 });
		expect(shown.at(-1)).toEqual({ day: 6, month: 11, year: 2026 });
	});

	test("the previous and next weeks are the weeks right before and after", () => {
		const { previous, next } = CalendarWeek.around({
			day: 2,
			month: 11,
			year: 2026,
		});

		expect(previous[0]).toEqual({ day: 23, month: 10, year: 2026 });
		expect(previous.at(-1)).toEqual({ day: 29, month: 10, year: 2026 });
		expect(next[0]).toEqual({ day: 7, month: 11, year: 2026 });
		expect(next.at(-1)).toEqual({ day: 13, month: 11, year: 2026 });
	});

	test("crosses the year boundary", () => {
		const { shown, next } = CalendarWeek.around({
			day: 31,
			month: 11,
			year: 2026,
		});

		expect(shown[0]).toEqual({ day: 28, month: 11, year: 2026 });
		expect(shown.at(-1)).toEqual({ day: 3, month: 0, year: 2027 });
		expect(next[0]).toEqual({ day: 4, month: 0, year: 2027 });
	});

	test("keeps the date itself as the current one", () => {
		const date = { day: 2, month: 11, year: 2026 };

		expect(CalendarWeek.around(date).current).toEqual(date);
	});
});
