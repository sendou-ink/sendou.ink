import { type Accessor, createMemo, For, Show } from "solid-js";
import type { SidebarEvent } from "~/features/calendar/core/UserEvents.server";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useRelativeDayFormat } from "~/hooks/intl/useRelativeDayFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import styles from "./EventsList.module.css";
import { ListLink } from "./ListItem";

export function EventsList(props: { events: SidebarEvent[] }) {
	const { t } = useTranslation(["front"]);
	const { relativeDayLabel } = useRelativeDayFormat();
	const { formatter: dateFormatter } = useDateTimeFormat({
		weekday: "long",
		month: "numeric",
		day: "numeric",
	});
	const {
		formatter: timeFormatter,
		timeZone,
		isLoaded,
	} = useDateTimeFormat({
		hour: "numeric",
		minute: "2-digit",
	});

	const eventLink = (event: Accessor<SidebarEvent>) => (
		<ListLink
			to={event().url}
			imageUrl={event().logoUrl ?? undefined}
			user={event().user ?? undefined}
			subtitle={timeFormatter().format(event().startsAt)}
		>
			{event().scrimStatus === "booked"
				? t("front:sideNav.scrimVs", { opponent: event().name })
				: event().scrimStatus === "looking"
					? t("front:sideNav.lookingForScrim")
					: event().scrimStatus === "requestPending"
						? t("front:sideNav.scrimRequestPending")
						: event().name}
		</ListLink>
	);

	const getDayKey = (time: Temporal.Instant) =>
		time
			.toZonedDateTimeISO(timeZone() ?? Temporal.Now.timeZoneId())
			.toPlainDate()
			.toString();

	const formatDayHeader = (time: Temporal.Instant) =>
		relativeDayLabel(time) ?? dateFormatter().format(time);

	const days = createMemo(() => {
		const groupedEvents = props.events.reduce<Record<string, SidebarEvent[]>>(
			(acc, event) => {
				const key = getDayKey(event.startsAt);
				if (!acc[key]) {
					acc[key] = [];
				}
				acc[key].push(event);
				return acc;
			},
			{},
		);

		return Object.entries(groupedEvents).map(([key, dayEvents]) => ({
			key,
			firstStartsAt: dayEvents[0].startsAt,
			events: dayEvents,
		}));
	});

	return (
		<Show
			when={props.events.length > 0}
			fallback={
				<div class={styles.emptyState}>{t("front:sideNav.noEvents")}</div>
			}
		>
			{/* which day an event falls on depends on the viewer's timezone, so while
			it is unknown the list is flat rather than absent */}
			<Show
				when={isLoaded()}
				fallback={
					<For each={props.events} keyed={eventKey}>
						{eventLink}
					</For>
				}
			>
				<For each={days()} keyed={(day) => day.key}>
					{(day) => (
						<div>
							<div class={styles.dayHeader}>
								{formatDayHeader(day().firstStartsAt)}
							</div>
							<For each={day().events} keyed={eventKey}>
								{eventLink}
							</For>
						</div>
					)}
				</For>
			</Show>
		</Show>
	);
}

function eventKey(event: SidebarEvent) {
	return `${event.type}-${event.id}`;
}
