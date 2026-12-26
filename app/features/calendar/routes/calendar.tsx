import { TZDate } from "@date-fns/tz";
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
import { calendarSearchParams } from "~/features/calendar/calendar-search-params";
import { calendarIcalFeed } from "~/features/calendar/calendar-urls";
import { useUserIntlPreference } from "~/hooks/intl/useUserIntlPreference";
import { dragToScroll } from "~/hooks/useDragToScroll";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import { localDateToDayMonthYear } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import type { SendouRouteHandle } from "~/utils/route-handle";
import type { DayMonthYear } from "~/utils/schema";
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

export const handle: SendouRouteHandle = {
	i18n: ["calendar", "front"],
	breadcrumb: () => ({
		imgPath: navIconUrl("calendar"),
		href: CALENDAR_PAGE,
		type: "IMAGE",
	}),
};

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

	const inViewerZone = (date: number) => {
		const zone = timeZone();
		return zone ? new TZDate(date, zone) : new Date(date);
	};
	const today = createMemo(() =>
		localDateToDayMonthYear(inViewerZone(Date.now())),
	);

	const week = createMemo(() =>
		CalendarWeek.around(data().dateViewed ?? today()),
	);
	const shownStartKey = () => {
		const first = week().shown[0];
		return `${first.year}-${first.month}-${first.day}`;
	};
	const eventTimesByDay = createMemo(() =>
		R.groupBy(data().eventTimes, (eventTime) => {
			const eventDate = inViewerZone(eventTime.at);
			return dayKey({ month: eventDate.getMonth(), day: eventDate.getDate() });
		}),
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
					<Show when={JSON.stringify(week().current)} keyed>
						{(_current) => <CalendarDatePicker dayMonthYear={week().current} />}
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
			<Show when={shownStartKey()} keyed>
				{(_shownStartKey) => (
					<ColumnsContainer>
						<For each={week().shown} keyed={dayKey}>
							{(date) => (
								<DayEventsColumn
									date={date().day}
									month={date().month}
									year={date().year}
									isToday={
										date().day === today().day &&
										date().month === today().month &&
										date().year === today().year
									}
									eventTimes={eventTimesByDay()[dayKey(date())] ?? []}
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

	const year = new Date().getFullYear();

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
					from={new Date(year, lowestDate().month, lowestDate().day)}
					to={new Date(year, highestDate().month, highestDate().day)}
					options={{ day: "numeric", month: "numeric" }}
					class={styles.navigateArrowButtonRange}
					wallClock
				/>
			</div>
		</a>
	);
}

function CalendarDatePicker(props: { dayMonthYear: DayMonthYear }) {
	const navigate = useNavigate();
	const dayHref = useCalendarDayHref();

	const onChange = (date: Date) => {
		navigate(
			dayHref({
				day: date.getDate(),
				month: date.getMonth(),
				year: date.getFullYear(),
			}),
		);
	};

	return (
		<SendouPopover
			trigger={
				<SendouButton class={styles.navigateButton} icon={<Calendar />} />
			}
		>
			<SendouCalendar
				class={styles.calendar}
				value={
					new Date(
						props.dayMonthYear.year,
						props.dayMonthYear.month,
						props.dayMonthYear.day,
					)
				}
				onChange={onChange}
				firstDayOfWeek="mon"
				weekSelection
			/>
		</SendouPopover>
	);
}

function useCalendarDayHref() {
	const [params] = useSearchParamsTyped(calendarSearchParams);

	return (dayMonthYear: DayMonthYear) =>
		calendarSearchParams.href(CALENDAR_PAGE, { ...params(), ...dayMonthYear });
}

function dayKey(date: Pick<DayMonthYear, "day" | "month">) {
	return `${date.month}-${date.day}`;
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
	date: number;
	month: number;
	year: number;
	isToday: boolean;
	eventTimes: CalendarWeekData["eventTimes"];
}) {
	const eventTimesCollapsed = useCollapsableEvents(() => props.eventTimes);

	return (
		<div
			data-today-column={props.isToday ? "true" : undefined}
			data-testid="day-column"
		>
			<DayHeader
				date={props.date}
				month={props.month}
				year={props.year}
				isToday={props.isToday}
			/>
			<div class={styles.dayEvents}>
				<For
					each={eventTimesCollapsed()}
					keyed={(eventTime) => eventTime.date.from.getTime()}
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

function DayHeader(props: {
	date: number;
	month: number;
	year: number;
	isToday: boolean;
}) {
	const date = () => new Date(props.year, props.month, props.date);

	return (
		<div
			class={[styles.dayHeader, { [styles.dayHeaderToday]: props.isToday }]}
			data-testid={props.isToday ? "today-header" : undefined}
		>
			<LocaleTime
				date={date()}
				options={{
					day: "numeric",
					month: "long",
				}}
				wallClock
			/>
			<div class={styles.dayHeaderWeekday}>
				<LocaleTime
					date={date()}
					options={{
						weekday: "long",
					}}
					wallClock
				/>
			</div>
		</div>
	);
}

function ClockHeader(props: {
	date: Date;
	toDate?: Date;
	hiddenEventsCount?: number;
	onToggleHidden: () => void;
	hiddenShown: boolean;
	class?: string;
}) {
	const isInThePast = () => (props.toDate ?? props.date).getTime() < Date.now();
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
