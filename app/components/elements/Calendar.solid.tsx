// twin-of: Calendar.tsx@568404ebf30b
import {
	addDays,
	addMonths,
	addYears,
	eachDayOfInterval,
	endOfMonth,
	endOfWeek,
	isSameDay,
	isSameMonth,
	isToday,
	startOfDay,
	startOfMonth,
	startOfWeek,
} from "date-fns";
import * as R from "remeda";
import { createMemo, createUniqueId, For, flush, Show } from "solid-js";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { createSeededSignal } from "~/hooks/seeded-signal";
import styles from "./Calendar.module.css";

const DAYS_IN_WEEK = 7;

export interface SendouCalendarProps {
	value: Date | null;
	onChange: (date: Date) => void;
	class?: string;
	/** Selecting a day selects (and highlights) its whole week. */
	weekSelection?: boolean;
	firstDayOfWeek?: "sun" | "mon";
}

/**
 * Month grid for picking a day. Arrow keys move a day or a week at a time,
 * Home/End jump to the ends of the week and PageUp/PageDown flip months
 * (years with Shift), following focus across month boundaries.
 */
export function SendouCalendar(props: SendouCalendarProps) {
	const { formatter: headingFormatter } = useDateTimeFormat(
		{
			month: "long",
			year: "numeric",
		},
		{ wallClock: true },
	);
	const { formatter: weekdayFormatter } = useDateTimeFormat(
		{
			weekday: "narrow",
		},
		{ wallClock: true },
	);
	const { formatter: dayFormatter } = useDateTimeFormat(
		{
			weekday: "long",
			day: "numeric",
			month: "long",
			year: "numeric",
		},
		{ wallClock: true },
	);
	const headingId = createUniqueId();
	let grid!: HTMLTableElement;

	const value = createMemo(() => props.value);
	const weekStartsOn = () => (props.firstDayOfWeek === "mon" ? 1 : 0);
	const [viewMonth, setViewMonth] = createSeededSignal(() =>
		startOfMonth(value() ?? new Date()),
	);
	const [focusedDate, setFocusedDate] = createSeededSignal(
		() => value() ?? startOfDay(new Date()),
	);

	const moveMonth = (offset: number) =>
		setViewMonth(addMonths(viewMonth(), offset));

	const moveFocusTo = (date: Date) => {
		setFocusedDate(date);
		if (!isSameMonth(date, viewMonth())) {
			setViewMonth(startOfMonth(date));
		}
		flush();
		grid.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
	};

	const onDayKeyDown = (event: KeyboardEvent, date: Date) => {
		const target = keyboardTarget(event, date, weekStartsOn());
		if (!target) return;
		event.preventDefault();
		moveFocusTo(target);
	};

	// the one day reachable with Tab: the focused day in this month, else the selection, else the first
	const tabStop = createMemo(() => {
		const focused = focusedDate();
		const month = viewMonth();
		const selected = value();

		return isSameMonth(focused, month)
			? focused
			: selected && isSameMonth(selected, month)
				? selected
				: month;
	});

	const weekdayNames = createMemo(() =>
		Array.from({ length: DAYS_IN_WEEK }, (_, i) =>
			weekdayFormatter().format(
				addDays(startOfWeek(viewMonth(), { weekStartsOn: weekStartsOn() }), i),
			),
		),
	);
	const weeks = createMemo(() => calendarWeeks(viewMonth(), weekStartsOn()));

	return (
		<div
			class={[
				props.class,
				styles.root,
				{ [styles.weekSelection]: props.weekSelection },
			]}
		>
			<header class={styles.header}>
				<button
					type="button"
					class={styles.navButton}
					aria-label="Previous month"
					onClick={() => moveMonth(-1)}
				>
					<ChevronLeft class={styles.navIcon} />
				</button>
				<h2 id={headingId} class={styles.heading}>
					{headingFormatter().format(viewMonth())}
				</h2>
				<button
					type="button"
					class={styles.navButton}
					aria-label="Next month"
					onClick={() => moveMonth(1)}
				>
					<ChevronRight class={styles.navIcon} />
				</button>
			</header>
			<table
				ref={grid}
				class={styles.grid}
				// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a date grid per the ARIA date picker pattern
				role="grid"
				aria-labelledby={headingId}
			>
				<thead>
					<tr>
						<For each={weekdayNames()} keyed={false}>
							{(weekday) => <th class={styles.headerCell}>{weekday()}</th>}
						</For>
					</tr>
				</thead>
				{/* biome-ignore-start lint/a11y/noNoninteractiveElementToInteractiveRole: gridcells of the date grid */}
				<tbody>
					<For each={weeks()} keyed={false}>
						{(week) => (
							<tr>
								<For each={week()} keyed={false}>
									{(day) => {
										const selected = createMemo(() => {
											const date = day();
											const selectedDate = value();

											return (
												selectedDate !== null &&
												date !== null &&
												isSameDay(date, selectedDate)
											);
										});

										return (
											// biome-ignore lint/a11y/useFocusableInteractive: the cell carries the selection, its button the focus
											<td
												role="gridcell"
												aria-selected={
													day() !== null
														? selected()
															? "true"
															: "false"
														: undefined
												}
											>
												<Show when={day()}>
													{(date) => (
														<button
															type="button"
															tabindex={isSameDay(date(), tabStop()) ? 0 : -1}
															class={styles.cell}
															aria-label={dayFormatter().format(date())}
															aria-current={
																isToday(date()) ? "date" : undefined
															}
															data-testid="choose-date-button"
															data-selected={selected() ? "true" : undefined}
															onClick={() => props.onChange(date())}
															onKeyDown={(event) => onDayKeyDown(event, date())}
														>
															{date().getDate()}
														</button>
													)}
												</Show>
											</td>
										);
									}}
								</For>
							</tr>
						)}
					</For>
				</tbody>
				{/* biome-ignore-end lint/a11y/noNoninteractiveElementToInteractiveRole: gridcells of the date grid */}
			</table>
		</div>
	);
}

function keyboardTarget(event: KeyboardEvent, date: Date, weekStartsOn: 0 | 1) {
	switch (event.key) {
		case "ArrowLeft":
			return addDays(date, -1);
		case "ArrowRight":
			return addDays(date, 1);
		case "ArrowUp":
			return addDays(date, -DAYS_IN_WEEK);
		case "ArrowDown":
			return addDays(date, DAYS_IN_WEEK);
		case "Home":
			return startOfWeek(date, { weekStartsOn });
		case "End":
			return startOfDay(endOfWeek(date, { weekStartsOn }));
		case "PageUp":
			return event.shiftKey ? addYears(date, -1) : addMonths(date, -1);
		case "PageDown":
			return event.shiftKey ? addYears(date, 1) : addMonths(date, 1);
		default:
			return null;
	}
}

/** The month's weeks as rows of seven, days of neighbouring months left as null. */
function calendarWeeks(monthStart: Date, weekStartsOn: 0 | 1) {
	const days = eachDayOfInterval({
		start: startOfWeek(monthStart, { weekStartsOn }),
		end: endOfWeek(endOfMonth(monthStart), { weekStartsOn }),
	});

	return R.chunk(days, DAYS_IN_WEEK).map((week) =>
		week.map((day) => (isSameMonth(day, monthStart) ? day : null)),
	);
}
