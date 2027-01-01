import type { JSX } from "@solidjs/web";
import { addDays, differenceInCalendarDays } from "date-fns";
import * as R from "remeda";
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useElementSize } from "~/hooks/useElementSize";
import { niceStep } from "~/utils/number";
import styles from "./LineChart.module.css";

const DEFAULT_WIDTH = 672;
const DEFAULT_HEIGHT = 170;
const MARGIN = { top: 12, bottom: 22, inline: 8 };
const MARGIN_TOP_WITH_PEAK_LABEL = 26;
/** Keeps the line's stroke from being clipped at the container's edges */
const SPARKLINE_MARGIN = 2;
/** From the plot's bottom edge to the x-axis labels' baseline */
const X_LABEL_OFFSET = MARGIN.bottom - 6;
const PEAK_LABEL_CLAMP = 48;
const PX_PER_DATE_LABEL = 120;
const PX_PER_NUMBER_LABEL = 60;
/** Keeps a middle x-axis label from overlapping the first or last one */
const X_LABEL_MIN_GAP_FROM_EDGE = 24;
const Y_TICKS_TARGET_COUNT = 3;
/** Keeps a tick's label from overlapping the baseline's */
const Y_TICK_MIN_GAP_FROM_BASELINE = 14;
/** From a y tick's grid line to its label's baseline, the label sits on top of the line */
const Y_LABEL_OFFSET = -4;
const SERIES_CLASSES = [styles.series0, styles.series1, styles.series2];
const HIGHLIGHT_CLASSES = [styles.highlight0, styles.highlight1];

export interface LineChartSeries {
	/** Shown in the tooltip when the chart has more than one series */
	label: JSX.Element;
	/** Sorted by `x` ascending */
	points: Array<{ x: number; y: number }>;
}

/**
 * SVG line chart that draws at the size its container gives it so the labels stay the same size
 * regardless of it. Height comes from the container, override it via `class`. Needs at least two points.
 */
export function LineChart(props: {
	series: LineChartSeries[];
	/** "date": `x` values are timestamps in milliseconds, `wallClock` when built from local date parts (see `useDateTimeFormat`); "number": plain numbers shown with an optional `suffix` */
	xAxis:
		| { type: "date"; wallClock?: boolean }
		| { type: "number"; suffix?: string };
	/** Formats `y` values for the tooltip and the peak label */
	formatValue?: (value: number) => string;
	/** Gradient fill below the lines */
	area?: boolean;
	/** Marks and labels the highest point of the first series */
	showPeak?: boolean;
	/** Markers at points of interest, e.g. one per build compared */
	highlight?: Array<{ x: number; y: number }>;
	/** Hovering shows the values closest to the pointer */
	interactive?: boolean;
	/** Only the lines, no axes, labels or grid lines, e.g. inline in a table row */
	sparkline?: boolean;
	class?: string;
	ariaLabel: string;
}) {
	const formatValue = (value: number) =>
		props.formatValue ? props.formatValue(value) : String(value);
	const wallClock = () => props.xAxis.type === "date" && props.xAxis.wallClock;
	const { formatter: dateLabelFormatter } = useDateTimeFormat(
		{
			month: "short",
			day: "numeric",
		},
		{ wallClock },
	);
	const { formatter: tooltipDateFormatter } = useDateTimeFormat(
		{
			weekday: "short",
			month: "short",
			day: "numeric",
		},
		{ wallClock },
	);
	const gradientIdPrefix = createUniqueId();
	const { ref: measureRef, size } = useElementSize<HTMLDivElement>();
	const [hoveredX, setHoveredX] = createSignal<number | null>(null);

	const width = () => size()?.width ?? DEFAULT_WIDTH;
	const height = () => size()?.height ?? DEFAULT_HEIGHT;
	const bounds = createMemo(() => {
		const allPoints = props.series.flatMap((s) => s.points);
		const xs = R.unique(allPoints.map((point) => point.x)).sort(
			(a, b) => a - b,
		);
		const ys = allPoints.map((point) => point.y);

		return {
			xs,
			minX: xs[0],
			maxX: xs[xs.length - 1],
			minY: Math.min(...ys),
			maxY: Math.max(...ys),
		};
	});

	const marginTop = () =>
		props.sparkline
			? SPARKLINE_MARGIN
			: props.showPeak
				? MARGIN_TOP_WITH_PEAK_LABEL
				: MARGIN.top;
	const marginBottom = () =>
		props.sparkline ? SPARKLINE_MARGIN : MARGIN.bottom;
	const innerHeight = () => height() - marginTop() - marginBottom();
	const yPercent = (value: number) => {
		const { minY, maxY } = bounds();
		return (1 - (value - minY) / (maxY - minY || 1)) * 100;
	};

	const yTicks = createMemo(() => {
		const { minY, maxY } = bounds();

		return niceTicks({
			min: minY,
			max: maxY,
			targetCount: props.sparkline ? 0 : Y_TICKS_TARGET_COUNT,
		}).filter(
			(tick) =>
				((yPercent(minY) - yPercent(tick.value)) / 100) * innerHeight() >=
				Y_TICK_MIN_GAP_FROM_BASELINE,
		);
	});
	const plotInset = () => (props.sparkline ? SPARKLINE_MARGIN : MARGIN.inline);
	const innerWidth = () => width() - plotInset() * 2;
	const xPercent = (value: number) => {
		const { minX, maxX } = bounds();
		return ((value - minX) / (maxX - minX || 1)) * 100;
	};
	const isFarEnoughFromEdges = (value: number) =>
		(xPercent(value) / 100) * innerWidth() >= X_LABEL_MIN_GAP_FROM_EDGE &&
		((100 - xPercent(value)) / 100) * innerWidth() >= X_LABEL_MIN_GAP_FROM_EDGE;

	const formatX = (value: number) => {
		const xAxis = props.xAxis;
		return xAxis.type === "date"
			? dateLabelFormatter().format(new Date(value))
			: `${value}${xAxis.suffix ?? ""}`;
	};
	// how many fit depends on the width which is only known once measured on the client
	const middleXLabels = createMemo(() => {
		if (!size() || props.sparkline) return [];

		const { minX, maxX } = bounds();
		const xAxis = props.xAxis;
		if (xAxis.type === "date") {
			return middleDates({
				first: new Date(minX),
				last: new Date(maxX),
				count: Math.floor(innerWidth() / PX_PER_DATE_LABEL) - 1,
			}).map((date) => ({
				value: date.getTime(),
				label: dateLabelFormatter().format(date),
			}));
		}

		return niceTicks({
			min: minX,
			max: maxX,
			targetCount: Math.floor(innerWidth() / PX_PER_NUMBER_LABEL),
		})
			.filter((tick) => isFarEnoughFromEdges(tick.value))
			.map((tick) => ({
				...tick,
				label: `${tick.label}${xAxis.suffix ?? ""}`,
			}));
	});

	const peak = createMemo(() =>
		props.showPeak
			? R.firstBy(props.series[0].points, [(point) => point.y, "desc"])
			: undefined,
	);

	const handlePointerMove = (
		event: PointerEvent & { currentTarget: HTMLDivElement },
	) => {
		if (!props.interactive) return;

		const rect = event.currentTarget.getBoundingClientRect();
		const pointerPercent =
			((event.clientX - rect.left - plotInset()) /
				(rect.width - plotInset() * 2)) *
			100;

		setHoveredX(
			R.firstBy(bounds().xs, (x) => Math.abs(xPercent(x) - pointerPercent)) ??
				null,
		);
	};

	const hover = createMemo(() => {
		const x = hoveredX();
		if (x === null) return null;

		const points = props.series.flatMap((s, seriesIndex) => {
			const point = s.points.find((p) => p.x === x);
			return point ? [{ ...point, seriesIndex, label: s.label }] : [];
		});
		if (points.length === 0) return null;

		return {
			x,
			points,
			xPercent: xPercent(x),
			yPercent: Math.min(...points.map((point) => yPercent(point.y))),
		};
	});

	return (
		<div
			ref={measureRef}
			class={[
				styles.container,
				props.class,
				{ [styles.interactive]: props.interactive },
			]}
			role="img"
			aria-label={props.ariaLabel}
			onPointerMove={handlePointerMove}
			onPointerDown={handlePointerMove}
			onPointerLeave={() => setHoveredX(null)}
		>
			{/* coordinates are percentages of the plot area so the server render matches the client's at any size */}
			<div
				class={styles.plot}
				style={{
					inset: `${marginTop()}px ${plotInset()}px ${marginBottom()}px`,
				}}
			>
				<svg
					class={styles.chart}
					viewBox="0 0 100 100"
					preserveAspectRatio="none"
					aria-hidden="true"
				>
					<For each={props.series} keyed={false}>
						{(s, seriesIndex) => {
							const linePath = createMemo(() =>
								s()
									.points.map(
										(point, index) =>
											`${index === 0 ? "M" : "L"}${xPercent(point.x).toFixed(2)} ${yPercent(point.y).toFixed(2)}`,
									)
									.join(" "),
							);
							const gradientId = `${gradientIdPrefix}-${seriesIndex}`;

							return (
								<g class={seriesColorClass(seriesIndex)}>
									{props.area ? (
										<>
											<defs>
												{/* presentation attributes, not CSS: the image export does not style elements inside defs */}
												<linearGradient
													id={gradientId}
													x1="0"
													y1="0"
													x2="0"
													y2="1"
												>
													<stop
														offset="0"
														stop-color="currentColor"
														stop-opacity="0.3"
													/>
													<stop
														offset="1"
														stop-color="currentColor"
														stop-opacity="0"
													/>
												</linearGradient>
											</defs>
											<path
												d={`${linePath()} L${xPercent(s().points[s().points.length - 1].x).toFixed(2)} 100 L${xPercent(s().points[0].x).toFixed(2)} 100 Z`}
												fill={`url(#${gradientId})`}
											/>
										</>
									) : null}
									<path class={styles.line} d={linePath()} />
								</g>
							);
						}}
					</For>
				</svg>
				<svg class={styles.chart} aria-hidden="true">
					{!props.sparkline ? (
						<line
							class={styles.gridLine}
							x1="0"
							y1="100%"
							x2="100%"
							y2="100%"
						/>
					) : null}
					<For each={yTicks()} keyed={(tick) => tick.label}>
						{(tick) => (
							<g>
								<line
									class={[styles.gridLine, styles.gridLineDashed]}
									x1="0"
									y1={`${yPercent(tick().value)}%`}
									x2="100%"
									y2={`${yPercent(tick().value)}%`}
								/>
								<text
									class={[styles.label, styles.yLabel]}
									x="0"
									y={`${yPercent(tick().value)}%`}
									dy={Y_LABEL_OFFSET}
								>
									{tick().label}
								</text>
							</g>
						)}
					</For>
					<Show when={hover()}>
						{(anchor) => (
							<line
								class={styles.hoverLine}
								x1={`${anchor().xPercent}%`}
								y1="0"
								x2={`${anchor().xPercent}%`}
								y2="100%"
							/>
						)}
					</Show>
					<For each={props.highlight} keyed={false}>
						{(point, index) => (
							<circle
								class={[
									styles.highlight,
									HIGHLIGHT_CLASSES[index % HIGHLIGHT_CLASSES.length],
								]}
								cx={`${xPercent(point().x)}%`}
								cy={`${yPercent(point().y)}%`}
								r={5}
							/>
						)}
					</For>
					<Show when={peak()}>
						{(peakPoint) => (
							<circle
								class={[styles.dot, seriesColorClass(0)]}
								cx={`${xPercent(peakPoint().x)}%`}
								cy={`${yPercent(peakPoint().y)}%`}
								r={4.5}
							/>
						)}
					</Show>
					<For each={hover()?.points} keyed={(point) => point.seriesIndex}>
						{(point) => (
							<circle
								class={[styles.dot, seriesColorClass(point().seriesIndex)]}
								cx={`${xPercent(point().x)}%`}
								cy={`${yPercent(point().y)}%`}
								r={4.5}
							/>
						)}
					</For>
					{!props.sparkline ? (
						<text class={styles.label} x="0" y="100%" dy={X_LABEL_OFFSET}>
							{formatX(bounds().minX)}
						</text>
					) : null}
					<For each={middleXLabels()} keyed={(xLabel) => xLabel.value}>
						{(xLabel) => (
							<text
								class={styles.label}
								x={`${xPercent(xLabel().value)}%`}
								y="100%"
								dy={X_LABEL_OFFSET}
								text-anchor="middle"
							>
								{xLabel().label}
							</text>
						)}
					</For>
					{!props.sparkline ? (
						<text
							class={styles.label}
							x="100%"
							y="100%"
							dy={X_LABEL_OFFSET}
							text-anchor="end"
						>
							{formatX(bounds().maxX)}
						</text>
					) : null}
				</svg>
				<Show when={hover() ? undefined : peak()}>
					{(peakPoint) => (
						<div
							class={styles.peakLabel}
							style={{
								left: `clamp(${PEAK_LABEL_CLAMP - plotInset()}px, ${xPercent(peakPoint().x)}%, calc(100% + ${plotInset() - PEAK_LABEL_CLAMP}px))`,
								top: `${yPercent(peakPoint().y)}%`,
							}}
						>
							{formatValue(peakPoint().y)}
						</div>
					)}
				</Show>
				<Show when={hover()}>
					{(anchor) => {
						const anchorX = () => (anchor().xPercent / 100) * innerWidth();

						return (
							<div
								class={styles.tooltip}
								style={{
									left: `${anchor().xPercent}%`,
									top: `${anchor().yPercent}%`,
									// centered on the point but kept inside the chart's edges
									translate: `clamp(${-plotInset() - anchorX()}px, -50%, calc(${innerWidth() + plotInset() - anchorX()}px - 100%)) calc(-100% - var(--s-3))`,
								}}
							>
								<div class={styles.tooltipHeader}>
									{props.xAxis.type === "date"
										? tooltipDateFormatter().format(new Date(anchor().x))
										: formatX(anchor().x)}
								</div>
								{props.series.length === 1 ? (
									<div class={styles.tooltipValue}>
										{formatValue(anchor().points[0].y)}
									</div>
								) : (
									<For
										each={anchor().points}
										keyed={(point) => point.seriesIndex}
									>
										{(point) => (
											<div class={styles.tooltipRow}>
												<div
													class={[
														styles.tooltipDot,
														seriesColorClass(point().seriesIndex),
													]}
												/>
												{point().label}
												<div class={styles.tooltipRowValue}>
													{formatValue(point().y)}
												</div>
											</div>
										)}
									</For>
								)}
							</div>
						);
					}}
				</Show>
			</div>
		</div>
	);
}

function seriesColorClass(seriesIndex: number) {
	return SERIES_CLASSES[seriesIndex % SERIES_CLASSES.length];
}

function middleDates({
	first,
	last,
	count,
}: {
	first: Date;
	last: Date;
	count: number;
}) {
	const daysBetween = differenceInCalendarDays(last, first);
	const labelsCount = Math.min(count, daysBetween - 1);
	if (labelsCount <= 0) return [];

	return R.unique(
		R.range(1, labelsCount + 1).map((index) =>
			Math.round((daysBetween * index) / (labelsCount + 1)),
		),
	).map((dayOffset) => addDays(first, dayOffset));
}

/** Round-numbered ticks strictly above `min` and up to `max` */
function niceTicks({
	min,
	max,
	targetCount,
}: {
	min: number;
	max: number;
	targetCount: number;
}) {
	const range = max - min;
	if (range <= 0 || targetCount <= 0) return [];

	const step = niceStep(range / targetCount);
	const decimals = Math.max(0, -Math.floor(Math.log10(step)));

	return R.range(Math.floor(min / step) + 1, Math.floor(max / step) + 1).map(
		(multiple) => {
			const value = multiple * step;
			return { value, label: value.toFixed(decimals) };
		},
	);
}
