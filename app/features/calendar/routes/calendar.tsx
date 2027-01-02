import { useNavigate } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, For, onSettled, Show } from "solid-js";
import { CopyToClipboardPopover } from "~/components/CopyToClipboardPopover";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouCalendar } from "~/components/elements/Calendar";
import { SendouPopover } from "~/components/elements/Popover";
import {
	Calendar,
	ChevronLeft,
	ChevronRight,
	Eye,
	EyeOff,
	Link as LinkIcon,
	MapPinned,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { Main } from "~/components/Main";
import { DAYS_SHOWN_AT_A_TIME } from "~/features/calendar/calendar-constants";
import { useCollapsableEvents } from "~/features/calendar/calendar-hooks";
import {
	calendarSearchParams,
	dayViewedParams,
} from "~/features/calendar/calendar-search-params";
import { calendarIcalFeed } from "~/features/calendar/calendar-urls";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { dragToScroll } from "~/hooks/useDragToScroll";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { RouteBreadcrumb } from "~/utils/breadcrumb";
import { isPast } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import { CALENDAR_PAGE, LAN_MAP_PAGE, navIconUrl } from "~/utils/urls";
import { whenAttached } from "~/utils/when-attached";
import type { CalendarWeekData } from "../api/calendar-queries";
import * as queries from "../api/calendar-queries";
import { FiltersBar } from "../components/FiltersBar";
import { TournamentCard } from "../components/TournamentCard";
import * as CalendarWeek from "../core/CalendarWeek";
import styles from "./calendar.module.css";

export const route = defineFileRoute("/calendar", {
	preload: ({ location }) => {
		void queries.calendarWeek(
			calendarSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const breadcrumb: RouteBreadcrumb = () => ({
	imgPath: navIconUrl("calendar"),
	href: CALENDAR_PAGE,
	type: "IMAGE",
});

export default function CalendarPage() {
	const { t } = useTranslation(["calendar", "common"]);
	const searchParams = useLocationSearchParams(calendarSearchParams);
	const data = createMemo(() => queries.calendarWeek(searchParams()));
	const { timeZone } = useUserIntlPreference();

	useMetaTags(() => ({
		title: "Calendar",
		ogTitle: "Splatoon competitive event calendar",
		image: ogPageImage("calendar"),
		description:
			"Browser Splatoon competitive tournaments and events both local and online. Events for players of all skill levels from newcomer to pro.",
	}));

	const today = createMemo(() => Temporal.Now.plainDateISO(timeZone()));
	const dayViewed = createMemo(() => data().dateViewed ?? today());

	const week = createMemo(() => CalendarWeek.around(dayViewed()));
	const eventTimesByDay = createMemo(() =>
		R.groupBy(data().eventTimes, (eventTime) =>
			eventTime.at
				.toZonedDateTimeISO(timeZone() ?? Temporal.Now.timeZoneId())
				.toPlainDate()
				.toString(),
		),
	);

	return (
		<Main
			breakoutContainer
			class={`stack lg ${styles.container}`}
			style={{ "--columns-count": String(DAYS_SHOWN_AT_A_TIME) }}
		>
			<div class={`${styles.columnsWidthContainer} ${styles.buttonsContainer}`}>
				<div class={styles.navigateButtonsContainer}>
					<NavigateButton icon={<ChevronLeft />} daysInterval={week().previous}>
						{t("common:actions.previous")}
					</NavigateButton>
					<NavigateButton icon={<ChevronRight />} daysInterval={week().next}>
						{t("common:actions.next")}
					</NavigateButton>
					<Show when={dayViewed().toString()} keyed>
						{(_dayViewed) => <CalendarDatePicker dayViewed={dayViewed()} />}
					</Show>
				</div>
				<div class="stack sm horizontal ml-auto">
					<LinkButton
						to={LAN_MAP_PAGE}
						icon={<MapPinned />}
						size="small"
						variant="outlined"
						testId="lan-map-button"
					>
						{t("calendar:lanMap.title")}
					</LinkButton>
					<CopyToClipboardPopover
						trigger={
							<SendouButton icon={<LinkIcon />} size="small" variant="outlined">
								{t("calendar:icalFeed")}
							</SendouButton>
						}
						url={calendarIcalFeed(data().filters)}
					/>
				</div>
			</div>
			<div class={styles.columnsWidthContainer}>
				<FiltersBar data={data()} />
			</div>
			<Show when={week().shown[0].toString()} keyed>
				{(_monday) => (
					<ColumnsContainer>
						<For each={week().shown} keyed={String}>
							{(date) => (
								<DayEventsColumn
									date={date()}
									isToday={date().equals(today())}
									eventTimes={eventTimesByDay()[date().toString()] ?? []}
								/>
							)}
						</For>
					</ColumnsContainer>
				)}
			</Show>
		</Main>
	);
}

function NavigateButton(props: {
	icon: JSX.Element;
	children: JSX.Element;
	daysInterval: ReturnType<typeof CalendarWeek.around>["shown"];
}) {
	const dayHref = useCalendarDayHref();

	const lowestDate = () => props.daysInterval[0];
	const highestDate = () => props.daysInterval[props.daysInterval.length - 1];

	return (
		<a
			href={dayHref(lowestDate())}
			class={`${styles.navigateButton} ${styles.navigateArrowButton}`}
			data-testid="calendar-navigate-button"
		>
			{props.icon}
			<div>
				<div>{props.children}</div>
				<LocaleTimeRange
					from={lowestDate()}
					to={highestDate()}
					options={{ day: "numeric", month: "numeric" }}
					class={styles.navigateArrowButtonRange}
				/>
			</div>
		</a>
	);
}

function CalendarDatePicker(props: { dayViewed: Temporal.PlainDate }) {
	const navigate = useNavigate();
	const dayHref = useCalendarDayHref();

	const onChange = (date: Temporal.PlainDate) => {
		navigate(dayHref(date));
	};

	return (
		<SendouPopover
			trigger={
				<SendouButton class={styles.navigateButton} icon={<Calendar />} />
			}
		>
			<SendouCalendar
				class={styles.calendar}
				value={props.dayViewed}
				onChange={onChange}
				firstDayOfWeek="mon"
				weekSelection
			/>
		</SendouPopover>
	);
}

function useCalendarDayHref() {
	const [params] = useSearchParamsTyped(calendarSearchParams);

	return (day: Temporal.PlainDate) =>
		calendarSearchParams.href(CALENDAR_PAGE, {
			...params(),
			...dayViewedParams(day),
		});
}

function ColumnsContainer(props: { children: JSX.Element }) {
	let container!: HTMLDivElement;

	onSettled(() => {
		const cancelScroll = whenAttached(
			() => container,
			() => scrollTodayToCenter(container),
		);
		const stopDragging = dragToScroll(container);

		return () => {
			cancelScroll();
			stopDragging();
		};
	});

	return (
		<div ref={container} class={styles.columnsContainer}>
			{props.children}
		</div>
	);
}

/** Centers today's column, leaving weeks that don't contain today scrolled to their first day. */
function scrollTodayToCenter(container: HTMLDivElement) {
	const todayColumn = container.querySelector<HTMLElement>(
		"[data-today-column]",
	);
	if (!todayColumn) return;

	const containerRect = container.getBoundingClientRect();
	const columnRect = todayColumn.getBoundingClientRect();

	container.scrollLeft +=
		columnRect.left -
		containerRect.left -
		(containerRect.width - columnRect.width) / 2;
}

function DayEventsColumn(props: {
	date: Temporal.PlainDate;
	isToday: boolean;
	eventTimes: CalendarWeekData["eventTimes"];
}) {
	const eventTimesCollapsed = useCollapsableEvents(() => props.eventTimes);

	return (
		<div
			data-today-column={props.isToday ? "true" : undefined}
			data-testid="day-column"
		>
			<DayHeader date={props.date} isToday={props.isToday} />
			<div class={styles.dayEvents}>
				<For
					each={eventTimesCollapsed()}
					keyed={(eventTime) => eventTime.date.from.epochMilliseconds}
				>
					{(eventTime, i) => (
						<div class="stack md">
							<ClockHeader
								date={eventTime().date.from}
								toDate={eventTime().date.to}
								hiddenEventsCount={eventTime().hiddenCount}
								hiddenShown={eventTime().hiddenShown}
								onToggleHidden={() => eventTime().onToggleHidden()}
								class={i() !== 0 ? "mt-4" : undefined}
							/>
							<For each={eventTime().eventsShown} keyed={(event) => event.id}>
								{(event) => <TournamentCard tournament={event()} />}
							</For>
						</div>
					)}
				</For>
			</div>
		</div>
	);
}

function DayHeader(props: { date: Temporal.PlainDate; isToday: boolean }) {
	return (
		<div
			class={[styles.dayHeader, { [styles.dayHeaderToday]: props.isToday }]}
			data-testid={props.isToday ? "today-header" : undefined}
		>
			<LocaleTime
				date={props.date}
				options={{
					day: "numeric",
					month: "long",
				}}
			/>
			<div class={styles.dayHeaderWeekday}>
				<LocaleTime
					date={props.date}
					options={{
						weekday: "long",
					}}
				/>
			</div>
		</div>
	);
}

function ClockHeader(props: {
	date: Temporal.Instant;
	toDate?: Temporal.Instant;
	hiddenEventsCount?: number;
	onToggleHidden: () => void;
	hiddenShown: boolean;
	class?: string;
}) {
	const isInThePast = () => isPast(props.toDate ?? props.date);
	const timeOptions: Intl.DateTimeFormatOptions = {
		hour: "numeric",
		minute: "numeric",
	};
	const timeClass = () => (isInThePast() ? "text-lighter italic" : undefined);

	return (
		<div class={[props.class, styles.clockHeader]}>
			<div class="stack horizontal justify-between">
				{props.toDate ? (
					<LocaleTimeRange
						from={props.date}
						to={props.toDate}
						options={timeOptions}
						class={timeClass()}
						data-testid="clock-header-time"
					/>
				) : (
					<LocaleTime
						class={timeClass()}
						date={props.date}
						options={timeOptions}
						data-testid="clock-header-time"
					/>
				)}
				{(props.hiddenEventsCount ?? 0) > 0 ? (
					<SendouButton
						icon={props.hiddenShown ? <Eye /> : <EyeOff />}
						onClick={props.onToggleHidden}
						variant="minimal"
						class={styles.hiddenEventsButton}
						data-testid="hidden-events-button"
					>
						{props.hiddenEventsCount}
					</SendouButton>
				) : null}
			</div>
			<div class={styles.clockHeaderDivider} />
		</div>
	);
}
