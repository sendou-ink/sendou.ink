import { describe, expect, test } from "vitest";
import { render } from "~/utils/test-render";
import { LocaleTime } from "./LocaleTime";
import { LocaleTimeRange } from "./LocaleTimeRange";

const INSTANT = Temporal.Instant.from("2027-01-15T12:30:00Z");

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "long",
	day: "numeric",
};
const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
};
const IN_TOKYO = { timeZone: "Asia/Tokyo" };

describe("LocaleTime", () => {
	test.each([
		["an Instant", INSTANT],
		["a Date", new Date(INSTANT.epochMilliseconds)],
		["a database timestamp", INSTANT.epochMilliseconds / 1000],
	])("shows %s in the zone of the options", async (_type, date) => {
		const screen = await render(() => (
			<LocaleTime date={date} options={{ ...TIME_OPTIONS, ...IN_TOKYO }} />
		));

		const time = screen.container.querySelector("time")!;
		expect(time.textContent).toContain("21:30");
		expect(time.dateTime).toBe("2027-01-15T12:30:00.000Z");
	});

	test.each([
		{
			type: "PlainDate",
			date: Temporal.PlainDate.from("2027-01-15"),
			options: DATE_OPTIONS,
			text: "January 15, 2027",
			dateTime: "2027-01-15",
		},
		{
			type: "date string",
			date: "2027-01-15",
			options: DATE_OPTIONS,
			text: "January 15, 2027",
			dateTime: "2027-01-15",
		},
		{
			type: "PlainDateTime",
			date: Temporal.PlainDateTime.from("2027-01-15T23:45"),
			options: { ...DATE_OPTIONS, ...TIME_OPTIONS },
			text: "January 15, 2027 at 23:45",
			dateTime: "2027-01-15T23:45:00",
		},
		{
			type: "PlainYearMonth",
			date: Temporal.PlainYearMonth.from("2027-01"),
			options: { month: "long", year: "numeric" } as const,
			text: "January 2027",
			dateTime: "2027-01",
		},
	])(
		"shows a $type as it is, whatever the zone",
		async ({ date, options, text, dateTime }) => {
			const screen = await render(() => (
				<LocaleTime date={date} options={{ ...options, ...IN_TOKYO }} />
			));

			const time = screen.container.querySelector("time")!;
			expect(time.textContent).toBe(text);
			expect(time.dateTime).toBe(dateTime);
		},
	);
});

describe("LocaleTimeRange", () => {
	test("shows a range of plain dates", async () => {
		const screen = await render(() => (
			<LocaleTimeRange
				from={Temporal.PlainDate.from("2027-01-15")}
				to={Temporal.PlainDate.from("2027-01-17")}
				options={DATE_OPTIONS}
			/>
		));

		expect(screen.container.textContent).toContain("January 15 – 17, 2027");
	});
});
