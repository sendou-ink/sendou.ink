import * as R from "remeda";
import { createMemo, For } from "solid-js";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./SeasonActivityCalendar.module.css";

const CALENDAR_WEEK_LENGTH = 7;
/** Thursday, the day that decides which month a week column belongs to */
const CALENDAR_WEEK_MONTH_DAY_INDEX = 3;
/** Monday and Friday, the only rows the calendar names */
const CALENDAR_NAMED_WEEKDAY_INDICES = [0, 4];

export type SeasonActivity = "sq" | "tournament" | "both";

/**
 * Calendar of a season's days, one column per week, colored by what the user played that day.
 * Days after `today` are marked as upcoming. Cell size follows the `--calendar-cell-size` variable (18px by default),
 * and `--calendar-weeks` is set to the number of week columns for sizing cells to the available width.
 */
export function SeasonActivityCalendar(props: {
	seasonDateRange: { starts: Temporal.Instant; ends: Temporal.Instant };
	/** Days with at least one set played, dates in "yyyy-MM-dd" format */
	activeDays: Array<{ date: string; activity: SeasonActivity }>;
	today?: Temporal.Instant;
	monthNames?: "long" | "short";
	class?: string;
}) {
	const { formatter, timeZone } = useDateTimeFormat(() => ({
		month: props.monthNames ?? "long",
	}));
	const dayOf = (time: Temporal.Instant) =>
		time.toZonedDateTimeISO(timeZone()).toPlainDate();

	const activityByDay = createMemo(
		() => new Map(props.activeDays.map((day) => [day.date, day.activity])),
	);
	const seasonFirstDay = createMemo(() => dayOf(props.seasonDateRange.starts));
	const today = createMemo(() => (props.today ? dayOf(props.today) : null));
	const weeks = createMemo(() =>
		seasonWeeks({
			seasonFirstDay: seasonFirstDay(),
			seasonLastDay: dayOf(props.seasonDateRange.ends),
		}),
	);
	const months = () => calendarMonths(weeks());
	const isUpcoming = (day: Temporal.PlainDate) => {
		const currentDay = today();
		return currentDay ? Temporal.PlainDate.compare(day, currentDay) > 0 : false;
	};

	return (
		<div
			class={[styles.container, props.class]}
			style={{ "--calendar-weeks": String(weeks().length) }}
		>
			<div class={styles.calendar}>
				<CalendarWeekdays firstWeek={weeks()[0]} />
				<div class={styles.calendarMonths}>
					<For each={months()} keyed={(month) => month.key}>
						{(month) => (
							<div class={styles.calendarMonth}>
								<div class={[styles.label, styles.calendarMonthName]}>
									{formatter().format(month().month)}
								</div>
								<div class={styles.calendarWeeks}>
									<For
										each={month().weeks}
										keyed={(week) => week[0].toString()}
									>
										{(week) => (
											<div class={styles.calendarWeek}>
												<For each={week()} keyed={(day) => day.toString()}>
													{(day) => (
														<div
															class={[
																styles.calendarCell,
																activityClass(
																	activityByDay().get(day().toString()),
																),
																{
																	[styles.calendarCellHidden]:
																		Temporal.PlainDate.compare(
																			day(),
																			seasonFirstDay(),
																		) < 0,
																	[styles.calendarUpcoming]: isUpcoming(day()),
																},
															]}
														/>
													)}
												</For>
											</div>
										)}
									</For>
								</div>
							</div>
						)}
					</For>
				</div>
			</div>
			<ActivityLegend />
		</div>
	);
}

function CalendarWeekdays(props: { firstWeek: Temporal.PlainDate[] }) {
	const { formatter } = useDateTimeFormat({ weekday: "short" });

	return (
		<div class={[styles.label, styles.calendarWeekdays]}>
			<For each={props.firstWeek} keyed={(day) => day.toString()}>
				{(day, dayIndex) => (
					<div class={styles.calendarWeekday}>
						{CALENDAR_NAMED_WEEKDAY_INDICES.includes(dayIndex())
							? formatter().format(day())
							: null}
					</div>
				)}
			</For>
		</div>
	);
}

/** Monday to Sunday week columns; an incomplete last week (a season ending mid-week) is left out. */
function seasonWeeks({
	seasonFirstDay,
	seasonLastDay,
}: {
	seasonFirstDay: Temporal.PlainDate;
	seasonLastDay: Temporal.PlainDate;
}): Temporal.PlainDate[][] {
	const firstMonday = seasonFirstDay.subtract({
		days: seasonFirstDay.dayOfWeek - 1,
	});
	const weeks: Temporal.PlainDate[][] = R.chunk(
		R.range(0, firstMonday.until(seasonLastDay).days + 1).map((days) =>
			firstMonday.add({ days }),
		),
		CALENDAR_WEEK_LENGTH,
	);

	const lastWeek = weeks[weeks.length - 1];
	if (weeks.length > 1 && lastWeek.length < CALENDAR_WEEK_LENGTH) {
		weeks.pop();
	}

	return weeks;
}

/** Groups the week columns under the month that holds most of the week */
function calendarMonths(weeks: Temporal.PlainDate[][]) {
	const months: Array<{
		key: string;
		month: Temporal.PlainDate;
		weeks: Temporal.PlainDate[][];
	}> = [];

	for (const week of weeks) {
		const monthDay =
			week[CALENDAR_WEEK_MONTH_DAY_INDEX] ?? week[week.length - 1];
		const key = monthDay.toPlainYearMonth().toString();
		const latestMonth = months[months.length - 1];

		if (latestMonth?.key === key) {
			latestMonth.weeks.push(week);
		} else {
			months.push({ key, month: monthDay, weeks: [week] });
		}
	}

	return months;
}

function ActivityLegend() {
	const { t } = useTranslation(["user"]);

	return (
		<div class={[styles.label, styles.calendarLegend]}>
			<div class={styles.calendarLegendItem}>
				<div class={[styles.calendarCell, styles.calendarSq]} />
				SendouQ
			</div>
			<div class={styles.calendarLegendItem}>
				<div class={[styles.calendarCell, styles.calendarTournament]} />
				{t("user:seasons.summary.activity.tournament")}
			</div>
			<div class={styles.calendarLegendItem}>
				<div class={[styles.calendarCell, styles.calendarBoth]} />
				{t("user:seasons.summary.activity.both")}
			</div>
		</div>
	);
}

function activityClass(activity?: SeasonActivity) {
	if (!activity) return undefined;

	switch (activity) {
		case "sq":
			return styles.calendarSq;
		case "tournament":
			return styles.calendarTournament;
		case "both":
			return styles.calendarBoth;
	}
}
