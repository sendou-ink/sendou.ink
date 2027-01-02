import * as R from "remeda";
import { createMemo, createUniqueId, For, flush, Show } from "solid-js";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { createSeededSignal } from "~/hooks/seeded-signal";
import styles from "./Calendar.module.css";

const DAYS_IN_WEEK = 7;

type FirstDayOfWeek = "sun" | "mon";

export interface SendouCalendarProps {
	value: Temporal.PlainDate | null;
	onChange: (date: Temporal.PlainDate) => void;
	class?: string;
	weekSelection?: boolean;
	firstDayOfWeek?: FirstDayOfWeek;
}

/**
 * Month grid for picking a day. Arrow keys move a day or a week at a time,
 * Home/End jump to the ends of the week and PageUp/PageDown flip months
 * (years with Shift), following focus across month boundaries.
 */
export function SendouCalendar(props: SendouCalendarProps) {
	const { formatter: headingFormatter, timeZone } = useDateTimeFormat({
		month: "long",
		year: "numeric",
	});
	const { formatter: weekdayFormatter } = useDateTimeFormat({
		weekday: "narrow",
	});
	const { formatter: dayFormatter } = useDateTimeFormat({
		weekday: "long",
		day: "numeric",
		month: "long",
		year: "numeric",
	});
	const headingId = createUniqueId();
	let grid!: HTMLTableElement;

	const value = createMemo(() => props.value);
	const today = createMemo(() => Temporal.Now.plainDateISO(timeZone()));
	const firstDayOfWeek = () => props.firstDayOfWeek ?? "sun";
	const [viewMonth, setViewMonth] = createSeededSignal(() =>
		(value() ?? today()).toPlainYearMonth(),
	);
	const [focusedDate, setFocusedDate] = createSeededSignal(
		() => value() ?? today(),
	);

	const moveMonth = (months: number) =>
		setViewMonth(viewMonth().add({ months }));

	const moveFocusTo = (date: Temporal.PlainDate) => {
		setFocusedDate(date);
		const month = date.toPlainYearMonth();
		if (!month.equals(viewMonth())) setViewMonth(month);
		flush();
		grid.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus();
	};

	const onDayKeyDown = (event: KeyboardEvent, date: Temporal.PlainDate) => {
		const target = keyboardTarget(event, date, firstDayOfWeek());
		if (!target) return;
		event.preventDefault();
		moveFocusTo(target);
	};

	const tabStop = createMemo(() => {
		const month = viewMonth();

		return (
			[focusedDate(), value()].find((date) =>
				date?.toPlainYearMonth().equals(month),
			) ?? month.toPlainDate({ day: 1 })
		);
	});

	const weeks = createMemo(() => calendarWeeks(viewMonth(), firstDayOfWeek()));
	const weekdayNames = createMemo(() => {
		const weekStart = startOfWeek(today(), firstDayOfWeek());

		return Array.from({ length: DAYS_IN_WEEK }, (_, days) =>
			weekdayFormatter().format(weekStart.add({ days })),
		);
	});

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

											return date && selectedDate
												? date.equals(selectedDate)
												: false;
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
															tabindex={date().equals(tabStop()) ? 0 : -1}
															class={styles.cell}
															aria-label={dayFormatter().format(date())}
															aria-current={
																date().equals(today()) ? "date" : undefined
															}
															data-testid="choose-date-button"
															data-selected={selected() ? "true" : undefined}
															onClick={() => props.onChange(date())}
															onKeyDown={(event) => onDayKeyDown(event, date())}
														>
															{date().day}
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

function keyboardTarget(
	event: KeyboardEvent,
	date: Temporal.PlainDate,
	firstDayOfWeek: FirstDayOfWeek,
) {
	switch (event.key) {
		case "ArrowLeft":
			return date.subtract({ days: 1 });
		case "ArrowRight":
			return date.add({ days: 1 });
		case "ArrowUp":
			return date.subtract({ weeks: 1 });
		case "ArrowDown":
			return date.add({ weeks: 1 });
		case "Home":
			return startOfWeek(date, firstDayOfWeek);
		case "End":
			return startOfWeek(date, firstDayOfWeek).add({ days: DAYS_IN_WEEK - 1 });
		case "PageUp":
			return date.subtract(event.shiftKey ? { years: 1 } : { months: 1 });
		case "PageDown":
			return date.add(event.shiftKey ? { years: 1 } : { months: 1 });
		default:
			return null;
	}
}

/** The month's weeks as rows of seven, days of neighbouring months left as null. */
function calendarWeeks(
	month: Temporal.PlainYearMonth,
	firstDayOfWeek: FirstDayOfWeek,
) {
	const firstDay = month.toPlainDate({ day: 1 });
	const leadingBlanks = startOfWeek(firstDay, firstDayOfWeek).until(
		firstDay,
	).days;
	const weekCount = Math.ceil(
		(leadingBlanks + month.daysInMonth) / DAYS_IN_WEEK,
	);

	return R.chunk(
		Array.from({ length: weekCount * DAYS_IN_WEEK }, (_, cellIdx) => {
			const day = cellIdx - leadingBlanks + 1;

			return day >= 1 && day <= month.daysInMonth
				? month.toPlainDate({ day })
				: null;
		}),
		DAYS_IN_WEEK,
	);
}

function startOfWeek(date: Temporal.PlainDate, firstDayOfWeek: FirstDayOfWeek) {
	const daysFromStart =
		firstDayOfWeek === "mon" ? date.dayOfWeek - 1 : date.dayOfWeek % 7;

	return date.subtract({ days: daysFromStart });
}
