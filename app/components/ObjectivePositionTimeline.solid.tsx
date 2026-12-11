// twin-of: ObjectivePositionTimeline.tsx@9ecb3c7d7fe8
/**
 * Tug-of-war chart of a Tower Control / Rainmaker objective along its track: the middle line is
 * the start, up is toward the end alpha pushes to and fills in alpha's color, down toward bravo's
 * goal in bravo's. Shares the objective chart's x-axis and y-label gutter so both line up.
 */

import * as R from "remeda";
import { createMemo, For } from "solid-js";
import { useElementSize } from "~/hooks/useElementSize";
import styles from "./ObjectivePositionTimeline.module.css";
import type { ObjectiveTimelineEvent } from "./ObjectiveTimeline";
import {
	TIMELINE_PLOT_GUTTER_PX,
	timelineTimeTicks,
} from "./objective-timeline-utils";

const TRACK_END = 100;
const POSITION_TICKS = [TRACK_END, 0, -TRACK_END];
const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 116;
const PLOT_PADDING_Y_PX = 6;
const Y_LABEL_GAP_PX = 6;

export function ObjectivePositionTimeline(props: {
	/** sorted by `t`; events without a position read are skipped */
	events: readonly ObjectiveTimelineEvent[];
	domain: [number, number];
}) {
	const { ref: measureRef, size } = useElementSize<HTMLDivElement>();

	const reads = createMemo(() =>
		props.events.flatMap((event) =>
			R.isNonNullish(event.data.position)
				? [{ t: event.t, position: event.data.position }]
				: [],
		),
	);

	const width = () => size()?.width ?? DEFAULT_WIDTH;
	const height = () => size()?.height ?? DEFAULT_HEIGHT;
	const xRange = () => Math.max(props.domain[1] - props.domain[0], 1);
	const plotLeft = TIMELINE_PLOT_GUTTER_PX;
	const plotRight = () => width();
	const plotTop = PLOT_PADDING_Y_PX;
	const plotBottom = () => height() - PLOT_PADDING_Y_PX;
	const xAt = (time: number) =>
		plotLeft + ((time - props.domain[0]) / xRange()) * (plotRight() - plotLeft);
	const yAt = (position: number) =>
		plotTop +
		((TRACK_END - position) / (2 * TRACK_END)) * (plotBottom() - plotTop);

	const withCrossings = createMemo(() => withZeroCrossings(reads()));
	const areaPath = (clamp: (position: number) => number) =>
		[
			`M${xAt(withCrossings()[0]!.t).toFixed(1)} ${yAt(0).toFixed(1)}`,
			...withCrossings().map(
				(read) =>
					`L${xAt(read.t).toFixed(1)} ${yAt(clamp(read.position)).toFixed(1)}`,
			),
			`L${xAt(withCrossings()[withCrossings().length - 1]!.t).toFixed(1)} ${yAt(0).toFixed(1)}`,
			"Z",
		].join(" ");

	return (
		<>
			{reads().length === 0 ? null : (
				<div class={styles.container}>
					<div ref={measureRef} class={styles.plot}>
						<svg
							class={styles.chart}
							viewBox={`0 0 ${width()} ${height()}`}
							aria-hidden="true"
						>
							<For
								each={timelineTimeTicks({
									min: props.domain[0],
									max: props.domain[1],
									plotWidth: plotRight() - plotLeft,
								})}
							>
								{(tick) => (
									<line
										class={[styles.gridLine, styles.gridLineDashed]}
										x1={xAt(tick)}
										y1={plotTop}
										x2={xAt(tick)}
										y2={plotBottom()}
									/>
								)}
							</For>
							{POSITION_TICKS.map((tick) => (
								<g>
									<line
										class={[
											styles.gridLine,
											tick === 0 ? styles.gridLineZero : styles.gridLineDashed,
										]}
										x1={plotLeft}
										y1={yAt(tick)}
										x2={plotRight()}
										y2={yAt(tick)}
									/>
									<text
										class={styles.label}
										x={plotLeft - Y_LABEL_GAP_PX}
										y={yAt(tick)}
										text-anchor="end"
										dominant-baseline="middle"
									>
										{Math.abs(tick)}
									</text>
								</g>
							))}
							<path
								class={[styles.area, styles.alpha]}
								d={areaPath((position) => Math.max(position, 0))}
							/>
							<path
								class={[styles.area, styles.bravo]}
								d={areaPath((position) => Math.min(position, 0))}
							/>
							<polyline
								class={styles.line}
								points={reads()
									.map(
										(read) =>
											`${xAt(read.t).toFixed(1)},${yAt(read.position).toFixed(1)}`,
									)
									.join(" ")}
							/>
						</svg>
					</div>
				</div>
			)}
		</>
	);
}

/** Inserts a read at each point the line crosses the middle, so clamping either side to zero keeps the exact shape. */
function withZeroCrossings(reads: Array<{ t: number; position: number }>) {
	return reads.flatMap((read, i) => {
		const previous = reads[i - 1];
		if (!previous || previous.position * read.position >= 0) return [read];

		const ratio = previous.position / (previous.position - read.position);
		return [
			{ t: previous.t + (read.t - previous.t) * ratio, position: 0 },
			read,
		];
	});
}
