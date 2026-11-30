import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { LinkButton } from "~/components/elements/Button";
import { LocaleTime } from "~/components/LocaleTime";
import { useHydrated } from "~/hooks/useHydrated";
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

export function EventCalendar({
	organizationSlug,
	month,
	year,
	events,
	fallbackLogoUrl,
}: EventCalendarProps) {
	const dates = nullPaddedDatesOfMonth({ month, year });
	const isHydrated = useHydrated();
	const { i18n } = useTranslation();

	const dayHeaders = Array.from({ length: 7 }, (_, i) => {
		const date = new Date(2024, 0, 1 + i);
		return new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(
			date,
		);
	});

	return (
		<div className={styles.calendarContainer}>
			<MonthSelector
				organizationSlug={organizationSlug}
				month={month}
				year={year}
			/>
			<div className={styles.calendar}>
				{dayHeaders.map((day) => (
					<div key={day} className={styles.calendarDayHeader}>
						{day}
					</div>
				))}
				{dates.map((date, i) => {
					const daysEvents = events.filter((event) => {
						const startTimeDate = databaseTimestampToDate(event.startsAt);

						return (
							isHydrated &&
							startTimeDate.getDate() === date?.getUTCDate() &&
							startTimeDate.getMonth() === date.getUTCMonth()
						);
					});

					return (
						<EventCalendarCell
							key={i}
							date={date}
							events={daysEvents}
							fallbackLogoUrl={fallbackLogoUrl}
						/>
					);
				})}
			</div>
		</div>
	);
}

function EventCalendarCell({
	date,
	events,
	fallbackLogoUrl,
}: {
	date: Date | null;
	events: SerializeFrom<typeof loader>["events"];
	fallbackLogoUrl: string;
}) {
	const isHydrated = useHydrated();

	return (
		<div
			className={clsx(styles.calendarDay, {
				[styles.calendarDayPrevious]: !date,
				[styles.calendarDayToday]:
					isHydrated &&
					date?.getUTCDate() === new Date().getDate() &&
					date?.getUTCMonth() === new Date().getMonth() &&
					date?.getUTCFullYear() === new Date().getFullYear(),
			})}
		>
			<div className={styles.calendarDayDate}>{date?.getUTCDate()}</div>
			{events.length === 1 ? (
				<img
					className={styles.calendarDayLogo}
					src={smallImageUrl(events[0].logoUrl ?? fallbackLogoUrl)}
					alt={events[0].name}
				/>
			) : null}
			{events.length > 1 ? (
				<div className={styles.calendarDayManyEvents}>{events.length}</div>
			) : null}
		</div>
	);
}

function MonthSelector({
	organizationSlug,
	month,
	year,
}: {
	organizationSlug: string;
	month: number;
	year: number;
}) {
	const date = new Date(Date.UTC(year, month, 15));

	return (
		<div className={styles.calendarMonthSelector}>
			<LinkButton
				variant="minimal"
				aria-label="Previous month"
				prefetch="intent"
				preventScrollReset
				to={tournamentOrganizationPage({
					organizationSlug,
					...(month === 0
						? { month: 11, year: year - 1 }
						: { month: date.getMonth() - 1, year: date.getFullYear() }),
				})}
			>
				{"<"}
			</LinkButton>
			<div>
				<LocaleTime
					date={date}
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
					organizationSlug,
					...(month === 11
						? { month: 0, year: year + 1 }
						: { month: date.getMonth() + 1, year: date.getFullYear() }),
				})}
			>
				{">"}
			</LinkButton>
		</div>
	);
}
