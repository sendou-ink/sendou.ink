// twin-of: GameTimeline.tsx@b0d3ac426814
/**
 * A game's scanned-timeline charts (player status bands above the objective-counter chart, plus a
 * TC/RM objective's position along its track) on one shared time axis. Hovering scrubs both: a cursor line spans the charts and a readout
 * shows the moment's state and any kills under the cursor.
 * Given `onSeek`, releasing a press on the plot picks that moment, and `playhead` marks one.
 */

import { clamp, isNonNullish } from "remeda";
import { createMemo, createSignal, For, Show } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { formatDuration } from "~/utils/duration";
import { abilityImageUrl } from "~/utils/urls";
import styles from "./GameTimeline.module.css";
import { Image, WeaponImage } from "./Image";
import { ObjectivePositionTimeline } from "./ObjectivePositionTimeline";
import {
	ObjectiveTimeline,
	type ObjectiveTimelineEvent,
} from "./ObjectiveTimeline";
import {
	smoothPenalties,
	TIMELINE_PLOT_GUTTER_PX,
	withFullCountsAtGameStart,
	withUnpushedTrackCounts,
} from "./objective-timeline-utils";
import {
	PLAYER_STATUS_TAIL_SECONDS,
	PlayerStatusTimeline,
	type PlayerStatusTimelineKill,
	type PlayerStatusTimelineKiller,
	type PlayerStatusTimelineSample,
	type PlayerStatusTimelineTeam,
	statusSpans,
} from "./PlayerStatusTimeline";

/** Cursor position past this fraction of the plot flips the readout to its left side. */
const READOUT_FLIP_RATIO = 0.55;
const READOUT_CURSOR_GAP_PX = 12;
/** Kill ticks this close to the cursor show up in the readout. */
const KILL_READOUT_RADIUS_PX = 4;

interface GameTimelineProps {
	objectiveEvents?: readonly ObjectiveTimelineEvent[];
	playerStatusSamples?: readonly PlayerStatusTimelineSample[];
	teams: readonly [PlayerStatusTimelineTeam, PlayerStatusTimelineTeam];
	killers?: readonly PlayerStatusTimelineKiller[];
}

interface SeekProps {
	/** called with the time (on the charts' axis) the plot was pressed at */
	onSeek?: (t: number) => void;
	/** time on the charts' axis to mark with a line */
	playhead?: number;
}

interface ScrubPosition {
	/** px from the plot area's left edge */
	x: number;
	/** px from the plot area's top edge */
	y: number;
	width: number;
	/** touch scrubs pin the readout to the top so the finger doesn't hide it */
	pinned: boolean;
}

export function GameTimeline(props: GameTimelineProps & SeekProps) {
	const [scrub, setScrub] = createSignal<ScrubPosition | null>(null);
	let plot!: HTMLDivElement;

	const samples = createMemo(() =>
		(props.playerStatusSamples ?? []).toSorted((a, b) => a.t - b.t),
	);
	const objective = createMemo(() =>
		chartedObjective(props.objectiveEvents, samples()),
	);
	const domain = createMemo(() =>
		timelineDomain(objective(), samples(), props.killers),
	);

	const handlePointer = (event: PointerEvent) => {
		const rect = plot.getBoundingClientRect();
		if (rect.width <= 0) return;
		setScrub({
			x: clamp(event.clientX - rect.left, { min: 0, max: rect.width }),
			y: clamp(event.clientY - rect.top, { min: 0, max: rect.height }),
			width: rect.width,
			pinned: event.pointerType === "touch",
		});
	};

	const handleSeek = (event: PointerEvent) => {
		const currentDomain = domain();
		const rect = plot.getBoundingClientRect();
		if (!props.onSeek || !currentDomain || rect.width <= 0) return;
		const x = event.clientX - rect.left;
		if (x < 0 || x > rect.width) return;
		props.onSeek(timeAt(currentDomain, x / rect.width));
	};

	return (
		<Show when={domain()}>
			{(shownDomain) => (
				<div
					class={[
						styles.root,
						{ [styles.seekable]: props.onSeek !== undefined },
					]}
					style={{ "--plot-gutter": `${TIMELINE_PLOT_GUTTER_PX}px` }}
					onPointerDown={handlePointer}
					onPointerMove={handlePointer}
					onPointerUp={handleSeek}
					onPointerLeave={(event) => {
						// touch fires a leave as the finger lifts; keep the readout up instead
						if (event.pointerType !== "touch") setScrub(null);
					}}
				>
					<TimelineCharts
						samples={samples()}
						objective={objective()}
						domain={shownDomain()}
						teams={props.teams}
						killers={props.killers}
					/>
					<div class={styles.plotOverlay} ref={plot}>
						{props.playhead !== undefined &&
						props.playhead >= shownDomain()[0] &&
						props.playhead <= shownDomain()[1] ? (
							<div
								class={styles.playhead}
								style={{
									left: `${ratioAt(shownDomain(), props.playhead) * 100}%`,
								}}
							/>
						) : null}
						<Show when={scrub()}>
							{(shownScrub) => (
								<ScrubReadout
									scrub={shownScrub()}
									domain={shownDomain()}
									objective={objective()}
									samples={samples()}
									teams={props.teams}
									killers={samples().length > 0 ? props.killers : undefined}
								/>
							)}
						</Show>
					</div>
				</div>
			)}
		</Show>
	);
}

function TimelineCharts(props: {
	samples: readonly PlayerStatusTimelineSample[];
	objective: readonly ObjectiveTimelineEvent[];
	domain: [number, number];
	teams: GameTimelineProps["teams"];
	killers?: readonly PlayerStatusTimelineKiller[];
}) {
	return (
		<>
			{props.samples.length > 0 ? (
				<PlayerStatusTimeline
					samples={props.samples}
					teams={props.teams}
					domain={props.domain}
					killers={props.killers}
				/>
			) : null}
			{props.objective.length > 0 ? (
				<ObjectiveTimeline
					events={props.objective}
					teamLabels={[props.teams[0].label, props.teams[1].label]}
					domain={props.domain}
				/>
			) : null}
			{props.objective.some((event) => event.data.position !== undefined) ? (
				<ObjectivePositionTimeline
					events={props.objective}
					domain={props.domain}
				/>
			) : null}
		</>
	);
}

function ScrubReadout(props: {
	scrub: ScrubPosition;
	domain: [number, number];
	objective: readonly ObjectiveTimelineEvent[];
	samples: readonly PlayerStatusTimelineSample[];
	teams: GameTimelineProps["teams"];
	killers?: readonly PlayerStatusTimelineKiller[];
}) {
	const { t } = useTranslation(["common"]);
	const time = createMemo(() =>
		timeAt(props.domain, props.scrub.x / props.scrub.width),
	);
	const objectiveNow = createMemo(() =>
		objectiveStateAt(props.objective, time()),
	);
	const statusNow = createMemo(() => playerStatusAt(props.samples, time()));
	const killsNow = (side: 0 | 1) => {
		const [min, max] = props.domain;
		const killRadius =
			(KILL_READOUT_RADIUS_PX / props.scrub.width) * (max - min);
		return (props.killers ?? [])
			.filter((killer) => killer.side === side)
			.flatMap((killer) => killer.kills)
			.filter((kill) => Math.abs(kill.t - time()) <= killRadius);
	};
	const flipped = () => props.scrub.x > props.scrub.width * READOUT_FLIP_RATIO;

	return (
		<>
			<div class={styles.scrubLine} style={{ left: `${props.scrub.x}px` }} />
			<div
				class={[styles.readout, { [styles.readoutPinned]: props.scrub.pinned }]}
				style={
					props.scrub.pinned
						? undefined
						: {
								top: `${props.scrub.y}px`,
								left: flipped()
									? undefined
									: `${props.scrub.x + READOUT_CURSOR_GAP_PX}px`,
								right: flipped()
									? `${props.scrub.width - props.scrub.x + READOUT_CURSOR_GAP_PX}px`
									: undefined,
							}
				}
			>
				<div class={styles.readoutTitle}>
					{formatDuration(time())}
					{isNonNullish(objectiveNow()?.clock)
						? ` · ${t("common:objectiveTimeline.timeLeft", {
								time: formatDuration(objectiveNow()!.clock!),
							})}`
						: null}
				</div>
				{([0, 1] as const).map((side) => (
					<div class={styles.readoutTeam}>
						<div class={styles.readoutTeamHeader}>
							<span
								class={[
									styles.swatch,
									side === 0 ? styles.swatchAlpha : styles.swatchBravo,
								]}
							/>
							<span class={styles.readoutTeamName}>
								{props.teams[side].label}
							</span>
							{objectiveNow() ? (
								<span class={styles.readoutScore}>
									{objectiveNow()!.scores[side] ?? "?"}
								</span>
							) : null}
							{isNonNullish(objectiveNow()?.penalties[side]) ? (
								<span class={styles.readoutPenalty}>
									{t("common:objectiveTimeline.penalty", {
										value: objectiveNow()!.penalties[side]!,
									})}
								</span>
							) : null}
							{objectiveNow()?.control === side ? (
								<span class={styles.readoutControl}>
									{t("common:objectiveTimeline.inControl")}
								</span>
							) : null}
							{isNonNullish(objectiveNow()?.position) &&
							pushingSide(objectiveNow()!.position!) === side ? (
								<span class={styles.readoutControl}>
									{t("common:objectiveTimeline.pushed", {
										value: Math.abs(objectiveNow()!.position!),
									})}
								</span>
							) : null}
						</div>
						{statusNow() ? (
							<>
								<StatusWeaponsRow
									label={t("common:playerStatusTimeline.splatted")}
									kind="dead"
									slots={statusNow()!.dead[side]}
									weapons={props.teams[side].weapons}
								/>
								<StatusWeaponsRow
									label={t("common:playerStatusTimeline.specialReady")}
									kind="special"
									slots={statusNow()!.special[side]}
									weapons={props.teams[side].weapons}
								/>
							</>
						) : null}
						<KillsRow kills={killsNow(side)} />
					</div>
				))}
			</div>
		</>
	);
}

function StatusWeaponsRow(props: {
	label: string;
	kind: "dead" | "special";
	slots: number[];
	weapons: (MainWeaponId | null)[];
}) {
	return (
		<>
			{props.slots.length === 0 ? null : (
				<div class={styles.readoutStatusRow}>
					<span
						class={[
							styles.readoutStatusLabel,
							props.kind === "dead"
								? styles.statusLabelDead
								: styles.statusLabelSpecial,
						]}
					>
						{props.label}
					</span>
					<span class={styles.readoutWeapons}>
						<For each={props.slots}>
							{(slot) => {
								const weaponSplId = () => props.weapons[slot];
								return (
									<>
										{isNonNullish(weaponSplId()) ? (
											<WeaponImage
												weaponSplId={weaponSplId()!}
												variant="badge"
												size={20}
											/>
										) : (
											<Image
												path={abilityImageUrl("UNKNOWN")}
												alt="?"
												size={20}
												class={styles.unknownWeapon}
											/>
										)}
									</>
								);
							}}
						</For>
					</span>
				</div>
			)}
		</>
	);
}

function KillsRow(props: { kills: PlayerStatusTimelineKill[] }) {
	const { t } = useTranslation(["common"]);

	return (
		<>
			{props.kills.length === 0 ? null : (
				<div class={styles.readoutStatusRow}>
					<span class={[styles.readoutStatusLabel, styles.statusLabelKill]}>
						{t("common:playerStatusTimeline.kill")}
					</span>
					<span>{props.kills.map((kill) => kill.name ?? "?").join(" · ")}</span>
				</div>
			)}
		</>
	);
}

/** Spans every read and, when the status rows draw them, the POV's kill ticks — the feed can outlive the other reads. */
function chartedObjective(
	objectiveEvents: readonly ObjectiveTimelineEvent[] | undefined,
	sortedSamples: readonly PlayerStatusTimelineSample[],
): ObjectiveTimelineEvent[] {
	const sorted = withUnpushedTrackCounts(
		(objectiveEvents ?? []).toSorted((a, b) => a.t - b.t),
	);
	if (sorted.length === 0) return sorted;
	return withFullCountsAtGameStart(
		sorted,
		Math.min(sorted[0]!.t, sortedSamples[0]?.t ?? Number.POSITIVE_INFINITY),
	);
}

/** `ratio` of the way across the plot (0 = left edge, 1 = right) as a time */
function timeAt([min, max]: [number, number], ratio: number): number {
	return min + ratio * (max - min);
}

function ratioAt([min, max]: [number, number], time: number): number {
	return (time - min) / (max - min);
}

function timelineDomain(
	objective: readonly ObjectiveTimelineEvent[],
	samples: readonly PlayerStatusTimelineSample[],
	killers: readonly PlayerStatusTimelineKiller[] | undefined,
): [number, number] | null {
	const killTimes =
		samples.length > 0
			? (killers ?? []).flatMap((killer) => killer.kills.map((kill) => kill.t))
			: [];
	const start = Math.min(
		objective[0]?.t ?? Number.POSITIVE_INFINITY,
		samples[0]?.t ?? Number.POSITIVE_INFINITY,
		...killTimes,
	);
	const end = Math.max(
		objective[objective.length - 1]?.t ?? Number.NEGATIVE_INFINITY,
		samples.length > 0
			? samples[samples.length - 1]!.t + PLAYER_STATUS_TAIL_SECONDS
			: Number.NEGATIVE_INFINITY,
		...killTimes,
	);
	if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
	return [start, Math.max(end, start + 1)];
}

interface ObjectiveStateAtTime {
	/** seconds shown on the match timer at the latest read; null = unreadable */
	clock: number | null;
	/** last readable count per team at the scrubbed moment */
	scores: [number | null, number | null];
	penalties: [number | null, number | null];
	control: 0 | 1 | null;
	/** TC/RM: the last read objective position (see ObjectiveTimelineSample); null when none */
	position: number | null;
}

/** State implied by the last objective read at or before `time`, scores carried across unreadable reads. */
function objectiveStateAt(
	sorted: readonly ObjectiveTimelineEvent[],
	time: number,
): ObjectiveStateAtTime | null {
	let index = -1;
	for (let i = 0; i < sorted.length; i++) {
		if (sorted[i]!.t > time) break;
		index = i;
	}
	if (index === -1) return null;

	const scores: [number | null, number | null] = [null, null];
	for (let i = 0; i <= index; i++) {
		scores[0] = sorted[i]!.data.score[0] ?? scores[0];
		scores[1] = sorted[i]!.data.score[1] ?? scores[1];
	}
	const penalties = ([0, 1] as const).map(
		(side) =>
			smoothPenalties(
				sorted.map((event) => ({
					t: event.t,
					penalty: event.data.penalty[side],
				})),
			)[index] ?? null,
	) as [number | null, number | null];
	const latest = sorted[index]!;
	let position: number | null = null;
	for (let i = 0; i <= index; i++) {
		position = sorted[i]!.data.position ?? position;
	}

	return {
		clock: latest.data.time,
		scores,
		penalties,
		control: latest.data.control,
		position,
	};
}

/** The side a track position is progress for: past the middle toward bravo's end is alpha's. */
function pushingSide(position: number): 0 | 1 | null {
	if (position === 0) return null;
	return position > 0 ? 0 : 1;
}

interface PlayerStatusAtTime {
	/** slot indexes inside a splatted band at the scrubbed moment, per side */
	dead: [number[], number[]];
	/** slot indexes inside a special-ready band at the scrubbed moment, per side */
	special: [number[], number[]];
}

/** Matches the rendered bands: a player counts only while inside a drawn span. */
function playerStatusAt(
	sorted: readonly PlayerStatusTimelineSample[],
	time: number,
): PlayerStatusAtTime | null {
	if (sorted.length === 0) return null;

	const activeSlots = (side: 0 | 1, kind: "dead" | "special") =>
		[0, 1, 2, 3].filter((slot) =>
			statusSpans(sorted, (sample) => sample[kind][side][slot]!).some(
				(span) => span.start <= time && time <= span.end,
			),
		);

	return {
		dead: [activeSlots(0, "dead"), activeSlots(1, "dead")],
		special: [activeSlots(0, "special"), activeSlots(1, "special")],
	};
}
