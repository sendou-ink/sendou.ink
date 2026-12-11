// twin-of: ObjectiveTimeline.tsx@d13937353a2a
/**
 * Line chart of a game's objective-counter reads, one falling line per team. Control is a state,
 * not a count, so it gets its own lane below the zero gridline (strip in the controlling team's
 * color); penalty is a translucent band between score and score + penalty, so its thickness is
 * the extra count to burn through. Series colors are the chart tokens from vars.css: the text-tier
 * colors are too pastel to tell apart as marks.
 */

import * as R from "remeda";
import { createMemo, For, Show } from "solid-js";
import { useElementSize } from "~/hooks/useElementSize";
import { formatDuration } from "~/utils/duration";
import styles from "./ObjectiveTimeline.module.css";
import {
	smoothPenalties,
	TIMELINE_PLOT_GUTTER_PX,
	timelineTimeTicks,
} from "./objective-timeline-utils";

/** count-axis units of gutter kept below zero for the control lane */
const CONTROL_LANE_DEPTH = 13;
const CONTROL_LANE_Y = -6;
const COUNT_TICK_STEP = 25;
const SUGGESTED_MAX_COUNT = 100;
const DEFAULT_WIDTH = 600;
const DEFAULT_HEIGHT = 240;
const PLOT_TOP_PX = 6;
const TIME_LABELS_HEIGHT_PX = 18;
const Y_LABEL_GAP_PX = 6;
/** Time labels closer than this to a plot edge are aligned inwards so they stay inside the card */
const TIME_LABEL_EDGE_PX = 14;

const SIDES = [0, 1] as const;

/** One objective-counter read, values in `[alpha, bravo]` order. */
interface ObjectiveTimelineSample {
	/** seconds shown on the match timer at the read ("3:35" = 215); null = unreadable */
	time: number | null;
	/** displayed count per team; null = unreadable */
	score: [number | null, number | null];
	/** penalty pill value per team; null = no pill (or unreadable) */
	penalty: [number | null, number | null];
	/** which team held the objective at the read; null = neither */
	control: 0 | 1 | null;
	/**
	 * TC/RM: the objective along its track, -100..100, positive toward the end
	 * alpha pushes to; absent on SZ, null = unread
	 */
	position?: number | null;
}

export interface ObjectiveTimelineEvent {
	/** whole seconds into the source (video, stream or game) the read was made at */
	t: number;
	data: ObjectiveTimelineSample;
}

export function ObjectiveTimeline(props: {
	events: readonly ObjectiveTimelineEvent[];
	teamLabels: readonly [string, string];
	/** x-axis range, shared with the player-status timeline */
	domain: [number, number];
}) {
	const { ref: measureRef, size } = useElementSize<HTMLDivElement>();

	const sorted = createMemo(() => props.events.toSorted((a, b) => a.t - b.t));

	const width = () => size()?.width ?? DEFAULT_WIDTH;
	const height = () => size()?.height ?? DEFAULT_HEIGHT;
	const series = createMemo(() =>
		SIDES.map((side) => {
			const penalties = smoothPenalties(
				sorted().map((event) => ({
					t: event.t,
					penalty: event.data.penalty[side],
				})),
			);
			const carriedScores = carryForward(
				sorted().map((event) => event.data.score[side]),
			);
			return { penalties, carriedScores };
		}),
	);

	const maxCount = createMemo(() =>
		Math.max(
			SUGGESTED_MAX_COUNT,
			...sorted().flatMap((event) =>
				event.data.score.filter((score) => typeof score === "number"),
			),
			...series().flatMap(({ penalties, carriedScores }) =>
				carriedScores.flatMap((score, i) =>
					typeof score === "number" ? [score + (penalties[i] ?? 0)] : [],
				),
			),
		),
	);
	const xMin = () => props.domain[0];
	const xRange = () => Math.max(props.domain[1] - props.domain[0], 1);

	const plotLeft = TIMELINE_PLOT_GUTTER_PX;
	const plotRight = () => width();
	const plotTop = PLOT_TOP_PX;
	const plotBottom = () => height() - TIME_LABELS_HEIGHT_PX;
	const xAt = (time: number) =>
		plotLeft + ((time - xMin()) / xRange()) * (plotRight() - plotLeft);
	const yAt = (count: number) =>
		plotTop +
		((maxCount() - count) / (maxCount() + CONTROL_LANE_DEPTH)) *
			(plotBottom() - plotTop);
	const zeroY = () => yAt(0);

	const countTicks = createMemo(() =>
		R.range(0, Math.floor(maxCount() / COUNT_TICK_STEP) + 1).map(
			(multiple) => multiple * COUNT_TICK_STEP,
		),
	);
	const timeTicks = createMemo(() =>
		timelineTimeTicks({
			min: props.domain[0],
			max: props.domain[1],
			plotWidth: plotRight() - plotLeft,
		}),
	);

	return (
		<>
			{sorted().length === 0 ? null : (
				<div class={styles.container}>
					<div class={styles.legend}>
						{SIDES.map((side) => (
							<span class={styles.legendItem}>
								<span class={[styles.swatch, sideClassName(side)]} />
								{props.teamLabels[side]}
							</span>
						))}
					</div>
					<div ref={measureRef} class={styles.plot}>
						<svg
							class={styles.chart}
							viewBox={`0 0 ${width()} ${height()}`}
							role="img"
							aria-label={`${props.teamLabels[0]} / ${props.teamLabels[1]}`}
						>
							<For each={timeTicks()}>
								{(tick) => (
									<line
										class={[styles.gridLine, styles.gridLineDashed]}
										x1={xAt(tick)}
										y1={plotTop}
										x2={xAt(tick)}
										y2={zeroY()}
									/>
								)}
							</For>
							<For each={countTicks()}>
								{(tick) => (
									<g>
										<line
											class={[
												styles.gridLine,
												tick === 0
													? styles.gridLineZero
													: styles.gridLineDashed,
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
											{tick}
										</text>
									</g>
								)}
							</For>
							{SIDES.map((side) => (
								<g class={sideClassName(side)}>
									<PenaltyBand
										events={sorted()}
										carriedScores={series()[side]!.carriedScores}
										penalties={series()[side]!.penalties}
										xAt={xAt}
										yAt={yAt}
									/>
								</g>
							))}
							{SIDES.map((side) => (
								<g class={sideClassName(side)}>
									<path
										class={styles.scoreLine}
										d={curvePath(
											sorted().flatMap((event) => {
												const score = event.data.score[side];
												return typeof score === "number"
													? [{ x: xAt(event.t), y: yAt(score) }]
													: [];
											}),
										)}
									/>
								</g>
							))}
							{SIDES.map((side) => (
								<g class={sideClassName(side)}>
									<For each={controlRuns(sorted(), side)}>
										{(run) => (
											<line
												class={styles.controlLane}
												x1={xAt(run.start)}
												y1={yAt(CONTROL_LANE_Y)}
												x2={xAt(run.end)}
												y2={yAt(CONTROL_LANE_Y)}
											/>
										)}
									</For>
								</g>
							))}
							<For each={timeTicks()}>
								{(tick) => (
									<text
										class={styles.label}
										x={xAt(tick)}
										y={height() - 4}
										text-anchor={timeLabelAnchor({
											x: xAt(tick),
											plotLeft,
											plotRight: plotRight(),
										})}
									>
										{formatDuration(tick)}
									</text>
								)}
							</For>
						</svg>
					</div>
				</div>
			)}
		</>
	);
}

/** Band between score and score + penalty; its edge is drawn only where a penalty exists so zero-height stretches stay invisible. */
function PenaltyBand(props: {
	events: readonly ObjectiveTimelineEvent[];
	carriedScores: (number | null)[];
	penalties: (number | null)[];
	xAt: (time: number) => number;
	yAt: (count: number) => number;
}) {
	const paths = createMemo(() => {
		if (!props.penalties.some((penalty) => (penalty ?? 0) > 0)) return null;

		const indexes = R.range(0, props.events.length).filter(
			(i) => typeof props.carriedScores[i] === "number",
		);
		const topPoints = indexes.map((i) => ({
			x: props.xAt(props.events[i]!.t),
			y: props.yAt(props.carriedScores[i]! + (props.penalties[i] ?? 0)),
		}));
		const bottomPoints = indexes.map((i) => ({
			x: props.xAt(props.events[i]!.t),
			y: props.yAt(props.carriedScores[i]!),
		}));
		const topSegments = curveSegments(topPoints);
		const bottomSegments = curveSegments(bottomPoints);
		if (topSegments.length === 0) return null;

		const area = [
			`M${point(topPoints[0]!)}`,
			...topSegments.map(forwardSegment),
			`L${point(bottomPoints[bottomPoints.length - 1]!)}`,
			...bottomSegments.toReversed().map(backwardSegment),
			"Z",
		].join(" ");

		const hasPenalty = (i: number) => (props.penalties[indexes[i]!] ?? 0) > 0;
		const edge = topSegments
			.map((segment, i) =>
				hasPenalty(i) || hasPenalty(i + 1)
					? `M${point(segment.from)} ${forwardSegment(segment)}`
					: "",
			)
			.join(" ");

		return { area, edge };
	});

	return (
		<Show when={paths()}>
			{(shownPaths) => (
				<>
					<path class={styles.penaltyBand} d={shownPaths().area} />
					{shownPaths().edge.trim() ? (
						<path class={styles.penaltyEdge} d={shownPaths().edge} />
					) : null}
				</>
			)}
		</Show>
	);
}

function sideClassName(side: 0 | 1) {
	return side === 0 ? styles.alpha : styles.bravo;
}

/** Last readable value at or before each index; null until the first one. */
function carryForward(values: (number | null)[]) {
	let last: number | null = null;
	return values.map((value) => {
		last = value ?? last;
		return last;
	});
}

/**
 * Stretches where the team held control. The read where control was lost is kept in the run so the
 * strip extends exactly to where control ended.
 */
function controlRuns(
	sorted: readonly ObjectiveTimelineEvent[],
	side: 0 | 1,
): Array<{ start: number; end: number }> {
	const runs: Array<{ start: number; end: number }> = [];
	let current: { start: number; end: number } | null = null;
	for (const [i, event] of sorted.entries()) {
		const inLane =
			event.data.control === side || sorted[i - 1]?.data.control === side;
		if (inLane) {
			current ??= { start: event.t, end: event.t };
			current.end = event.t;
		} else if (current) {
			runs.push(current);
			current = null;
		}
	}
	if (current) runs.push(current);

	return runs;
}

function timeLabelAnchor({
	x,
	plotLeft,
	plotRight,
}: {
	x: number;
	plotLeft: number;
	plotRight: number;
}) {
	if (x - plotLeft < TIME_LABEL_EDGE_PX) return "start";
	if (plotRight - x < TIME_LABEL_EDGE_PX) return "end";
	return "middle";
}

interface Point {
	x: number;
	y: number;
}

interface CurveSegment {
	from: Point;
	control1: Point;
	control2: Point;
	to: Point;
}

function curvePath(points: Point[]) {
	if (points.length === 0) return "";

	return [
		`M${point(points[0]!)}`,
		...curveSegments(points).map(forwardSegment),
	].join(" ");
}

/** Monotone cubic interpolation (Fritsch–Carlson, like d3's curveMonotoneX): smooth without overshooting the reads. */
function curveSegments(points: Point[]): CurveSegment[] {
	if (points.length < 2) return [];

	const secants = points.slice(1).map((to, i) => safeSlope(points[i]!, to));
	const tangents = points.map((current, i) => {
		const previous = points[i - 1];
		const next = points[i + 1];
		if (!previous || !next) return secants[Math.min(i, secants.length - 1)]!;

		const secantBefore = secants[i - 1]!;
		const secantAfter = secants[i]!;
		const widthBefore = current.x - previous.x;
		const widthAfter = next.x - current.x;
		const weighted =
			widthBefore + widthAfter > 0
				? (secantBefore * widthAfter + secantAfter * widthBefore) /
					(widthBefore + widthAfter)
				: 0;
		return (
			(Math.sign(secantBefore) + Math.sign(secantAfter)) *
				Math.min(
					Math.abs(secantBefore),
					Math.abs(secantAfter),
					0.5 * Math.abs(weighted),
				) || 0
		);
	});

	return points.slice(1).map((to, i) => {
		const from = points[i]!;
		const third = (to.x - from.x) / 3;
		return {
			from,
			control1: { x: from.x + third, y: from.y + third * tangents[i]! },
			control2: { x: to.x - third, y: to.y - third * tangents[i + 1]! },
			to,
		};
	});
}

function safeSlope(from: Point, to: Point) {
	const width = to.x - from.x;
	return width > 0 ? (to.y - from.y) / width : 0;
}

function forwardSegment(segment: CurveSegment) {
	return `C${point(segment.control1)} ${point(segment.control2)} ${point(segment.to)}`;
}

function backwardSegment(segment: CurveSegment) {
	return `C${point(segment.control2)} ${point(segment.control1)} ${point(segment.from)}`;
}

function point({ x, y }: Point) {
	return `${x.toFixed(1)} ${y.toFixed(1)}`;
}
