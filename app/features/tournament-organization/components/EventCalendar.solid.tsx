// twin-of: EventCalendar.tsx@9946cbe05139
import { For } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { useHydrated } from "~/hooks/useHydrated";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { databaseTimestampToDate, nullPaddedDatesOfMonth } from "~/utils/dates";
import type { SerializeFrom } from "~/utils/remix";
import { smallImageUrl } from "~/utils/urls";
import type { loader } from "../loaders/org.$slug.server";
import { tournamentOrganizationPage } from "../tournament-organization-urls";
import styles from "./EventCalendar.module.css";

interface EventCalendarProps {
	organizationSlug: string;
	month: number;
	year: number;
	events: SerializeFrom<typeof loader>["events"];
	fallbackLogoUrl: string;
}

export function EventCalendar(props: EventCalendarProps) {
	const dates = () =>
		nullPaddedDatesOfMonth({ month: props.month, year: props.year });
	const isHydrated = useHydrated();
	const { i18n } = useTranslation();

	const dayHeaders = () =>
		Array.from({ length: 7 }, (_, i) => {
			const date = new Date(2024, 0, 1 + i);
			return new Intl.DateTimeFormat(i18n.language, {
				weekday: "short",
			}).format(date);
		});

	const daysEvents = (date: Date | null) =>
		props.events.filter((event) => {
			const startTimeDate = databaseTimestampToDate(event.startsAt);

			return (
				isHydrated() &&
				startTimeDate.getDate() === date?.getUTCDate() &&
				startTimeDate.getMonth() === date.getUTCMonth()
			);
		});

	return (
		<div class={styles.calendarContainer}>
			<MonthSelector
				organizationSlug={props.organizationSlug}
				month={props.month}
				year={props.year}
			/>
			<div class={styles.calendar}>
				<For each={dayHeaders()}>
					{(day) => <div class={styles.calendarDayHeader}>{day}</div>}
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
	date: Date | null;
	events: SerializeFrom<typeof loader>["events"];
	fallbackLogoUrl: string;
}) {
	const isHydrated = useHydrated();

	const isToday = () =>
		isHydrated() &&
		props.date?.getUTCDate() === new Date().getDate() &&
		props.date?.getUTCMonth() === new Date().getMonth() &&
		props.date?.getUTCFullYear() === new Date().getFullYear();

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
			<div class={styles.calendarDayDate}>{props.date?.getUTCDate()}</div>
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
	const date = () => new Date(Date.UTC(props.year, props.month, 15));

	return (
		<div class={styles.calendarMonthSelector}>
			<LinkButton
				variant="minimal"
				aria-label="Previous month"
				prefetch="intent"
				preventScrollReset
				to={tournamentOrganizationPage({
					organizationSlug: props.organizationSlug,
					...(props.month === 0
						? { month: 11, year: props.year - 1 }
						: { month: date().getMonth() - 1, year: date().getFullYear() }),
				})}
			>
				{"<"}
			</LinkButton>
			<div>
				<LocaleTime
					date={date()}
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
					...(props.month === 11
						? { month: 0, year: props.year + 1 }
						: { month: date().getMonth() + 1, year: date().getFullYear() }),
				})}
			>
				{">"}
			</LinkButton>
		</div>
	);
}
