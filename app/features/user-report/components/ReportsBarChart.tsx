import * as R from "remeda";
import { createMemo, createSignal, For } from "solid-js";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useElementSize } from "~/hooks/useElementSize";
import { useHydrated } from "~/hooks/useHydrated";
import { niceStep } from "~/utils/number";
import styles from "./ReportsBarChart.module.css";

const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 184;
const MARGIN = { top: 8, right: 4, bottom: 20 };
const Y_LABEL_GAP_PX = 6;
const Y_LABEL_CHAR_WIDTH_PX = 7;
const PX_PER_COUNT_TICK = 32;
const PX_PER_MONTH_LABEL = 52;
const BAR_WIDTH_RATIO = 0.7;
const MAX_BAR_WIDTH_PX = 40;
const BAR_RADIUS_PX = 3;
const TOOLTIP_CLAMP = 40;

/** One bar per calendar month, count axis starting at zero. */
export function ReportsBarChart(props: {
	monthlyCounts: Array<{
		month: Temporal.PlainYearMonth;
		count: number;
	}>;
}) {
	const isHydrated = useHydrated();

	// drawn to the size of its container, which the server does not know
	return (
		<>
			{!isHydrated() || props.monthlyCounts.length === 0 ? (
				<div class={styles.container} />
			) : (
				<Chart monthlyCounts={props.monthlyCounts} />
			)}
		</>
	);
}

function Chart(props: {
	monthlyCounts: Array<{ month: Temporal.PlainYearMonth; count: number }>;
}) {
	const { ref: measureRef, size } = useElementSize<HTMLDivElement>();
	const { formatter: monthFormatter } = useDateTimeFormat({
		month: "short",
		year: "2-digit",
	});
	const [hoveredIndex, setHoveredIndex] = createSignal<number | null>(null);

	const layout = createMemo(() => {
		const { width, height } = size() ?? {
			width: DEFAULT_WIDTH,
			height: DEFAULT_HEIGHT,
		};
		const plotTop = MARGIN.top;
		const plotBottom = height - MARGIN.bottom;
		const countTicks = countTickValues({
			maxCount: Math.max(...props.monthlyCounts.map(({ count }) => count)),
			maxTickCount: Math.max(
				2,
				Math.floor((plotBottom - plotTop) / PX_PER_COUNT_TICK),
			),
		});
		const topCount = countTicks[countTicks.length - 1]!;
		const plotLeft =
			String(topCount).length * Y_LABEL_CHAR_WIDTH_PX + Y_LABEL_GAP_PX;
		const plotRight = width - MARGIN.right;
		const bandWidth = (plotRight - plotLeft) / props.monthlyCounts.length;

		return {
			width,
			height,
			plotTop,
			plotBottom,
			countTicks,
			topCount,
			plotLeft,
			plotRight,
			bandWidth,
			barWidth: Math.min(bandWidth * BAR_WIDTH_RATIO, MAX_BAR_WIDTH_PX),
			monthLabelEvery: Math.ceil(PX_PER_MONTH_LABEL / bandWidth),
		};
	});

	const yAt = (count: number) =>
		layout().plotBottom -
		(count / layout().topCount) * (layout().plotBottom - layout().plotTop);
	const bandCenterX = (index: number) =>
		layout().plotLeft + layout().bandWidth * index + layout().bandWidth / 2;

	const handlePointerMove = (
		event: PointerEvent & { currentTarget: SVGSVGElement },
	) => {
		const rect = event.currentTarget.getBoundingClientRect();
		const pointerX =
			((event.clientX - rect.left) / rect.width) * layout().width;

		setHoveredIndex(
			R.clamp(Math.floor((pointerX - layout().plotLeft) / layout().bandWidth), {
				min: 0,
				max: props.monthlyCounts.length - 1,
			}),
		);
	};

	const hovered = () => {
		const index = hoveredIndex();
		return typeof index === "number" ? props.monthlyCounts[index] : undefined;
	};

	return (
		<div class={styles.container}>
			<div ref={measureRef} class={styles.plot}>
				<svg
					class={styles.chart}
					viewBox={`0 0 ${layout().width} ${layout().height}`}
					role="img"
					aria-label="Reports per month"
					onPointerMove={handlePointerMove}
					onPointerDown={handlePointerMove}
					onPointerLeave={() => setHoveredIndex(null)}
				>
					<For each={layout().countTicks}>
						{(tick) => (
							<g>
								<line
									class={[
										styles.gridLine,
										{ [styles.gridLineDashed]: tick !== 0 },
									]}
									x1={layout().plotLeft}
									y1={yAt(tick)}
									x2={layout().plotRight}
									y2={yAt(tick)}
								/>
								<text
									class={styles.label}
									x={layout().plotLeft - Y_LABEL_GAP_PX}
									y={yAt(tick)}
									text-anchor="end"
									dominant-baseline="middle"
								>
									{tick}
								</text>
							</g>
						)}
					</For>
					{typeof hoveredIndex() === "number" ? (
						<rect
							class={styles.hoverBand}
							x={layout().plotLeft + layout().bandWidth * hoveredIndex()!}
							y={layout().plotTop}
							width={layout().bandWidth}
							height={layout().plotBottom - layout().plotTop}
						/>
					) : null}
					<For
						each={props.monthlyCounts}
						keyed={(monthlyCount) => monthlyCount.month.toString()}
					>
						{(monthlyCount, index) => (
							<>
								{monthlyCount().count > 0 ? (
									<path
										class={styles.bar}
										d={roundedTopBarPath({
											x: bandCenterX(index()) - layout().barWidth / 2,
											y: yAt(monthlyCount().count),
											width: layout().barWidth,
											height: yAt(0) - yAt(monthlyCount().count),
										})}
									/>
								) : null}
							</>
						)}
					</For>
					<For
						each={props.monthlyCounts}
						keyed={(monthlyCount) => monthlyCount.month.toString()}
					>
						{(monthlyCount, index) => (
							<>
								{index() % layout().monthLabelEvery === 0 ? (
									<text
										class={styles.label}
										x={bandCenterX(index())}
										y={layout().height - 6}
										text-anchor="middle"
									>
										{monthFormatter().format(monthlyCount().month)}
									</text>
								) : null}
							</>
						)}
					</For>
				</svg>
				{hovered() && typeof hoveredIndex() === "number" ? (
					<div
						class={styles.tooltip}
						style={{
							left: `${R.clamp(bandCenterX(hoveredIndex()!), {
								min: TOOLTIP_CLAMP,
								max: layout().width - TOOLTIP_CLAMP,
							})}px`,
							top: `${yAt(hovered()!.count)}px`,
						}}
					>
						<div class={styles.tooltipMonth}>
							{monthFormatter().format(hovered()!.month)}
						</div>
						<div class={styles.tooltipCount}>{hovered()!.count}</div>
					</div>
				) : null}
			</div>
		</div>
	);
}

/** Integer ticks from zero with a round step, the last one at or above `maxCount`. */
function countTickValues(args: { maxCount: number; maxTickCount: number }) {
	const step = Math.max(
		1,
		niceStep(Math.max(args.maxCount, 1) / (args.maxTickCount - 1)),
	);
	const tickCount = Math.max(1, Math.ceil(args.maxCount / step));

	return R.range(0, tickCount + 1).map((multiple) => multiple * step);
}

function roundedTopBarPath(args: {
	x: number;
	y: number;
	width: number;
	height: number;
}) {
	const radius = Math.min(BAR_RADIUS_PX, args.width / 2, args.height);
	const { x, y, width, height } = args;

	return [
		`M${x} ${y + height}`,
		`V${y + radius}`,
		`Q${x} ${y} ${x + radius} ${y}`,
		`H${x + width - radius}`,
		`Q${x + width} ${y} ${x + width} ${y + radius}`,
		`V${y + height}`,
		"Z",
	].join(" ");
}
