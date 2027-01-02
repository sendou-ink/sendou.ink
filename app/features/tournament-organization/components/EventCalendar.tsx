import { For } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useHydrated } from "~/hooks/useHydrated";
import { localTimeZone, nullPaddedDatesOfMonth } from "~/utils/dates";
import { smallImageUrl } from "~/utils/urls";
import type { OrganizationEventsData } from "../api/organization-queries";
import { tournamentOrganizationPage } from "../tournament-organization-urls";
import styles from "./EventCalendar.module.css";

const A_MONDAY = Temporal.PlainDate.from("2024-01-01");

interface EventCalendarProps {
	organizationSlug: string;
	month: number;
	year: number;
	events: OrganizationEventsData["events"];
	fallbackLogoUrl: string;
}

export function EventCalendar(props: EventCalendarProps) {
	const dates = () =>
		nullPaddedDatesOfMonth(
			Temporal.PlainYearMonth.from({
				year: props.year,
				month: props.month + 1,
			}),
		);
	const isHydrated = useHydrated();
	const { formatter: weekdayFormatter } = useDateTimeFormat({
		weekday: "short",
	});

	const daysEvents = (date: Temporal.PlainDate | null) =>
		date && isHydrated()
			? props.events.filter((event) =>
					event.startsAt
						.toZonedDateTimeISO(localTimeZone())
						.toPlainDate()
						.equals(date),
				)
			: [];

	const weekDates = Array.from({ length: 7 }, (_, i) =>
		A_MONDAY.add({ days: i }),
	);

	return (
		<div class={styles.calendarContainer}>
			<MonthSelector
				organizationSlug={props.organizationSlug}
				month={props.month}
				year={props.year}
			/>
			<div class={styles.calendar}>
				<For each={weekDates} keyed={(date) => date.dayOfWeek}>
					{(date) => (
						<div class={styles.calendarDayHeader}>
							{weekdayFormatter().format(date())}
						</div>
					)}
				</For>
				<For each={dates()} keyed={false}>
					{(date) => (
						<EventCalendarCell
							date={date()}
							events={daysEvents(date())}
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
	events: OrganizationEventsData["events"];
	fallbackLogoUrl: string;
}) {
	const isHydrated = useHydrated();

	const isToday = () =>
		isHydrated() &&
		props.date?.equals(Temporal.Now.plainDateISO(localTimeZone()));

	return (
		<div
			class={[
				styles.calendarDay,
				{
					[styles.calendarDayPrevious]: !props.date,
					[styles.calendarDayToday]: isToday(),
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
	month: number;
	year: number;
}) {
	const shownMonth = () =>
		Temporal.PlainYearMonth.from({
			year: props.year,
			month: props.month + 1,
		});

	return (
		<div class={styles.calendarMonthSelector}>
			<LinkButton
				variant="minimal"
				aria-label="Previous month"
				prefetch="intent"
				preventScrollReset
				to={tournamentOrganizationPage({
					organizationSlug: props.organizationSlug,
					...monthParams(shownMonth().subtract({ months: 1 })),
				})}
			>
				{"<"}
			</LinkButton>
			<div>
				<LocaleTime
					date={shownMonth()}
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
					...monthParams(shownMonth().add({ months: 1 })),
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
