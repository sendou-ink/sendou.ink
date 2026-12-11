// twin-of: ScheduleTracks.tsx@74adfedf103a
import { type Accessor, createMemo, createSignal, For } from "solid-js";
import { ChevronLeft, ChevronRight } from "~/components/icons/lucide";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { AVAILABILITY } from "../availability-constants";
import type { DayTimeRange } from "../availability-types";
import styles from "./ScheduleTracks.module.css";

const AXIS_LABEL_EVERY_HOURS = 2;
const MINUTES_IN_HOUR = 60;
/** However little is on the tracks, a compact window still reads as a stretch of a day. */
const MIN_FITTED_SPAN_MINUTES = 4 * MINUTES_IN_HOUR;

export type ClockWindow = ReturnType<typeof useClockWindow>;

/**
 * The hours the day tracks show and how a day range maps onto them. Defaults to the evening
 * hours people play in, the expanders widening towards the morning on either end. `fitTo`
 * compacts it around what is on the tracks instead (read-only views), so the width goes to the
 * bars rather than hours nobody is free in. The expanders still open the full day either way.
 *
 * `fitTo` and `expandTo` are accessors; `trackStart`, `trackEnd`, `hours`, `earlierShown` and
 * `laterShown` are returned as accessors, `pct` and `barStyle` read them when called.
 */
export function useClockWindow(
	options: {
		/** Everything drawn on the tracks, in minutes from their own day's midnight. */
		fitTo?: Accessor<Array<DayTimeRange>>;
		/** Content the window must reach even outside the default hours (a typed time, a week saved in another timezone). For the editor. */
		expandTo?: Accessor<Array<DayTimeRange>>;
	} = {},
) {
	const [earlierShown, setEarlierShown] = createSignal(false);
	const [laterShown, setLaterShown] = createSignal(false);

	const defaultWindow = createMemo(() => {
		const fitted = fittedWindow(options.fitTo?.());
		const expanded = fittedWindow(options.expandTo?.());

		return {
			start:
				fitted?.start ??
				Math.min(
					expanded?.start ?? Number.POSITIVE_INFINITY,
					AVAILABILITY.TRACK_START_MINUTES,
				),
			end:
				fitted?.end ??
				Math.max(
					expanded?.end ?? Number.NEGATIVE_INFINITY,
					AVAILABILITY.TRACK_END_MINUTES,
				),
		};
	});

	const trackStart = createMemo(() =>
		earlierShown()
			? Math.min(
					AVAILABILITY.TRACK_EARLIER_START_MINUTES,
					defaultWindow().start,
				)
			: defaultWindow().start,
	);
	const trackEnd = createMemo(() =>
		laterShown()
			? Math.max(AVAILABILITY.TRACK_LATER_END_MINUTES, defaultWindow().end)
			: defaultWindow().end,
	);

	const pct = (minutes: number) =>
		((Math.min(Math.max(minutes, trackStart()), trackEnd()) - trackStart()) /
			(trackEnd() - trackStart())) *
		100;

	const hours = createMemo(() => {
		const result: Array<number> = [];
		for (
			let hour = trackStart() / MINUTES_IN_HOUR;
			hour <= trackEnd() / MINUTES_IN_HOUR;
			hour += AXIS_LABEL_EVERY_HOURS
		) {
			result.push(hour);
		}
		return result;
	});

	return {
		trackStart,
		trackEnd,
		hours,
		earlierShown,
		setEarlierShown,
		laterShown,
		setLaterShown,
		pct,
		barStyle: (range: DayTimeRange) => ({
			left: `${pct(range.start)}%`,
			width: `${pct(range.end) - pct(range.start)}%`,
		}),
	};
}

/** Whole hours around everything on the tracks, rounded so a label lands on both edges. Null when nothing to fit. */
function fittedWindow(ranges?: Array<DayTimeRange>) {
	if (!ranges || ranges.length === 0) return null;

	const start =
		Math.floor(
			Math.min(...ranges.map((range) => range.start)) / MINUTES_IN_HOUR,
		) * MINUTES_IN_HOUR;
	const end =
		Math.ceil(Math.max(...ranges.map((range) => range.end)) / MINUTES_IN_HOUR) *
		MINUTES_IN_HOUR;

	const labelStep = AXIS_LABEL_EVERY_HOURS * MINUTES_IN_HOUR;
	const span = Math.max(end - start, MIN_FITTED_SPAN_MINUTES);

	return { start, end: start + Math.ceil(span / labelStep) * labelStep };
}

/** The hour labels above the day tracks, with the expanders widening the clock window. */
export function ClockAxis(props: {
	clockWindow: ClockWindow;
	/** Midnight of any of the shown days, the hour labels are read off it. */
	dayStartsAt: Date;
	/** `dayStartsAt` is built from local date parts, see `useDateTimeFormat` */
	wallClock?: boolean;
}) {
	const { t } = useTranslation(["schedule"]);
	const { formatter } = useDateTimeFormat(
		{ hour: "numeric" },
		{ wallClock: () => props.wallClock },
	);

	const hourAt = (hour: number) =>
		new Date(props.dayStartsAt.getTime() + hour * MINUTES_IN_HOUR * 60 * 1000);

	return (
		<>
			<button
				type="button"
				class={[styles.axisToggle, styles.axisLead]}
				onClick={() =>
					props.clockWindow.setEarlierShown(!props.clockWindow.earlierShown())
				}
			>
				{props.clockWindow.earlierShown() ? (
					<ChevronRight size={12} aria-hidden="true" />
				) : (
					<ChevronLeft size={12} aria-hidden="true" />
				)}
				{t("schedule:editor.earlier")}
			</button>
			<div class={styles.axis}>
				<For each={props.clockWindow.hours()}>
					{(hour) => (
						<span
							class={[
								styles.axisLabel,
								{
									[styles.axisLabelFirst]:
										hour * MINUTES_IN_HOUR === props.clockWindow.trackStart(),
									[styles.axisLabelLast]:
										hour * MINUTES_IN_HOUR === props.clockWindow.trackEnd(),
								},
							]}
							style={{
								left: `${props.clockWindow.pct(hour * MINUTES_IN_HOUR)}%`,
							}}
						>
							{formatter().format(hourAt(hour))}
						</span>
					)}
				</For>
			</div>
			<button
				type="button"
				class={[styles.axisToggle, styles.axisTrail]}
				onClick={() =>
					props.clockWindow.setLaterShown(!props.clockWindow.laterShown())
				}
			>
				{t("schedule:editor.later")}
				{props.clockWindow.laterShown() ? (
					<ChevronLeft size={12} aria-hidden="true" />
				) : (
					<ChevronRight size={12} aria-hidden="true" />
				)}
			</button>
		</>
	);
}

/** The hour gridlines of one day track, midnight drawn stronger than the rest. */
export function TrackTicks(props: { clockWindow: ClockWindow }) {
	const innerHours = () =>
		props.clockWindow
			.hours()
			.filter(
				(hour) =>
					hour * MINUTES_IN_HOUR > props.clockWindow.trackStart() &&
					hour * MINUTES_IN_HOUR < props.clockWindow.trackEnd(),
			);

	return (
		<For each={innerHours()}>
			{(hour) => (
				<div
					class={[styles.tick, { [styles.tickMidnight]: hour === 24 }]}
					style={{ left: `${props.clockWindow.pct(hour * MINUTES_IN_HOUR)}%` }}
				/>
			)}
		</For>
	);
}

/** A commitment on a day track: a hatched block naming what the time is taken by. */
export function TrackCommitment(props: {
	clockWindow: ClockWindow;
	range: DayTimeRange;
	name: string;
}) {
	return (
		<div
			class={styles.commitment}
			style={props.clockWindow.barStyle(props.range)}
			title={props.name}
			data-testid="availability-commitment"
		>
			<span class={[styles.commitmentName, "truncate"]}>{props.name}</span>
		</div>
	);
}
