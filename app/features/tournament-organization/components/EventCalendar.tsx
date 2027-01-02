import * as R from "remeda";
import { createMemo, For } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { nullPaddedDatesOfMonth } from "~/utils/dates";
import { smallImageUrl } from "~/utils/urls";
import type { OrganizationEventsData } from "../api/organization-queries";
import { tournamentOrganizationPage } from "../tournament-organization-urls";
import styles from "./EventCalendar.module.css";

const A_MONDAY = Temporal.PlainDate.from("2024-01-01");

interface EventCalendarProps {
	organizationSlug: string;
	/** Counted from 0. */
	month: number;
	year: number;
	events: OrganizationEventsData["events"];
	fallbackLogoUrl: string;
}

export function EventCalendar(props: EventCalendarProps) {
	const month = () =>
		Temporal.PlainYearMonth.from({
			year: props.year,
			month: props.month + 1,
		});
	const isHydrated = useHydrated();
	const { formatter: weekdayFormatter, timeZone } = useDateTimeFormat({
		weekday: "short",
	});

	const eventsByDay = createMemo(() =>
		isHydrated()
			? R.groupBy(props.events, (event) =>
					event.startsAt
						.toZonedDateTimeISO(timeZone())
						.toPlainDate()
						.toString(),
				)
			: {},
	);
	const today = createMemo(() =>
		isHydrated() ? Temporal.Now.plainDateISO(timeZone()) : null,
	);

	const weekDates = Array.from({ length: 7 }, (_, i) =>
		A_MONDAY.add({ days: i }),
	);

	return (
		<div class={styles.calendarContainer}>
			<MonthSelector
				organizationSlug={props.organizationSlug}
				month={month()}
			/>
			<div class={styles.calendar}>
				<For each={weekDates} keyed={(date) => date.dayOfWeek}>
					{(date) => (
						<div class={styles.calendarDayHeader}>
							{weekdayFormatter().format(date())}
						</div>
					)}
				</For>
				<For each={nullPaddedDatesOfMonth(month())} keyed={false}>
					{(date) => (
						<EventCalendarCell
							date={date()}
							today={today()}
							events={eventsByDay()[String(date())] ?? []}
							fallbackLogoUrl={props.fallbackLogoUrl}
						/>
					)}
				</For>
			</div>
		</div>
	);
}

function EventCalendarCell(props: {
	date: Temporal.PlainDate | null;
	today: Temporal.PlainDate | null;
	events: OrganizationEventsData["events"];
	fallbackLogoUrl: string;
}) {
	return (
		<div
			class={[
				styles.calendarDay,
				{
					[styles.calendarDayPrevious]: !props.date,
					[styles.calendarDayToday]: Boolean(
						props.date && props.today?.equals(props.date),
					),
				},
			]}
		>
			<div class={styles.calendarDayDate}>{props.date?.day}</div>
			{props.events.length === 1 ? (
				<img
					class={styles.calendarDayLogo}
					src={smallImageUrl(props.events[0].logoUrl ?? props.fallbackLogoUrl)}
					alt={props.events[0].name}
				/>
			) : null}
			{props.events.length > 1 ? (
				<div class={styles.calendarDayManyEvents}>{props.events.length}</div>
			) : null}
		</div>
	);
}

function MonthSelector(props: {
	organizationSlug: string;
	month: Temporal.PlainYearMonth;
}) {
	return (
		<div class={styles.calendarMonthSelector}>
			<LinkButton
				variant="minimal"
				aria-label="Previous month"
				prefetch="intent"
				preventScrollReset
				to={tournamentOrganizationPage({
					organizationSlug: props.organizationSlug,
					...monthParams(props.month.subtract({ months: 1 })),
				})}
			>
				{"<"}
			</LinkButton>
			<div>
				<LocaleTime
					date={props.month}
					options={{
						year: "numeric",
						month: "numeric",
					}}
				/>
			</div>
			<LinkButton
				variant="minimal"
				aria-label="Following month"
				prefetch="intent"
				preventScrollReset
				to={tournamentOrganizationPage({
					organizationSlug: props.organizationSlug,
					...monthParams(props.month.add({ months: 1 })),
				})}
			>
				{">"}
			</LinkButton>
		</div>
	);
}

/** The page's search params count months from 0. */
function monthParams({ month, year }: Temporal.PlainYearMonth) {
	return { month: month - 1, year };
}
