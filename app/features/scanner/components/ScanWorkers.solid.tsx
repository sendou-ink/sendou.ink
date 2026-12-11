// twin-of: ScanWorkers.tsx@8a7676991e77
/**
 * A running VoD scan: the overall progress, then one tile per worker showing
 * the frames of its slice of the file, whether it is reading gameplay or
 * skimming past dead air, and how many games it has found.
 */
import type { JSX } from "@solidjs/web";
import { For, onSettled } from "solid-js";
import { Check, X } from "~/components/icons/lucide";
import { formatDuration } from "~/utils/duration";
import { buildScannerMatches } from "../core/match-builder";
import styles from "./ScanWorkers.module.css";
import { StatusPill } from "./SessionHeader";
import type { ScanEvent } from "./session-data";
import {
	setVodLaneCanvas,
	useVodScanProgress,
	type VodScanLane,
} from "./vod-scan";

export function ScanWorkers(props: {
	events: ScanEvent[];
	children?: JSX.Element;
}) {
	const gameStarts = () =>
		buildScannerMatches(props.events).flatMap(({ match }) =>
			match.startsAt === null ? [] : [match.startsAt],
		);

	return (
		<div class={styles.scanWorkers}>
			<div class={styles.headerRow}>
				<StatusPill>Scanning</StatusPill>
				<ProgressText />
			</div>
			<Lanes gameStarts={gameStarts()} />
			{props.children}
		</div>
	);
}

function ProgressText() {
	const scanProgress = useVodScanProgress();
	return (
		<span class={styles.progressText}>
			{(() => {
				const progress = scanProgress().progress;
				return progress
					? `${Math.round((progress.t / Math.max(1, progress.duration)) * 100)}% · ${formatDuration(progress.t)} / ${formatDuration(progress.duration)}${progress.rate > 0 ? ` · ${progress.rate.toFixed(1)}× realtime` : ""}`
					: "opening the file…";
			})()}
		</span>
	);
}

function Lanes(props: { gameStarts: number[] }) {
	const scanProgress = useVodScanProgress();
	const progress = () => scanProgress().progress;

	return (
		<>
			<progress
				class={styles.progress}
				value={progress()?.t ?? 0}
				max={progress()?.duration ?? 1}
			/>
			<div class={styles.laneGrid}>
				<For each={progress()?.lanes ?? []} keyed={false}>
					{(lane, i) => (
						<LaneTile
							index={i}
							lane={lane()}
							games={
								props.gameStarts.filter(
									(t) => t >= lane().tStart && t < lane().tEnd,
								).length
							}
						/>
					)}
				</For>
			</div>
		</>
	);
}

function LaneTile(props: { index: number; lane: VodScanLane; games: number }) {
	let canvas!: HTMLCanvasElement;
	onSettled(() => {
		setVodLaneCanvas(props.index, canvas);
		return () => setVodLaneCanvas(props.index, null);
	});
	const laneProgress = () =>
		(props.lane.t - props.lane.tStart) /
		Math.max(1, props.lane.tEnd - props.lane.tStart);

	return (
		<div class={[styles.lane, { [styles.laneDone]: props.lane.done }]}>
			<div class={styles.laneScreen}>
				<canvas ref={canvas} class={styles.canvas} />
				<span class={styles.laneChip}>Worker {props.index + 1}</span>
				<span
					class={[
						styles.modeChip,
						{
							[styles.modeActive]:
								!props.lane.done && props.lane.mode === "active",
						},
					]}
				>
					{props.lane.failed ? (
						<>
							<X size={12} /> Gave up
						</>
					) : props.lane.done ? (
						<>
							<Check size={12} /> Done
						</>
					) : props.lane.mode === "active" ? (
						"Reading"
					) : (
						"Skimming"
					)}
				</span>
				<div class={styles.laneFooter}>
					<span class={styles.laneClock}>{formatDuration(props.lane.t)}</span>
					<div class={styles.laneBar}>
						<div
							class={styles.laneBarFill}
							style={{ width: `${laneProgress() * 100}%` }}
						/>
					</div>
				</div>
			</div>
			<div class={styles.laneMeta}>
				<span>
					{formatDuration(props.lane.tStart)} –{" "}
					{formatDuration(props.lane.tEnd)}
				</span>
				<span class={styles.laneGames}>
					{props.games} {props.games === 1 ? "game" : "games"}
				</span>
			</div>
		</div>
	);
}
