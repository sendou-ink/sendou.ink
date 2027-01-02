export type MonthYear = {
	month: number;
	year: number;
};

/** First and last month of the X Rank season that ended before the given month. */
export function monthYearToSpan(monthYear: MonthYear): {
	from: Temporal.PlainYearMonth;
	to: Temporal.PlainYearMonth;
} {
	const month = Temporal.PlainYearMonth.from(monthYear);

	return {
		from: month.subtract({ months: 3 }),
		to: month.subtract({ months: 1 }),
	};
}
