// twin-of: PlayerStatusTimeline.tsx@36f6c99256d4
/**
 * Per-player splatted / special-held bands over a game's scanned icon-strip reads, rendered above
 * the ObjectiveTimeline on the same `t` axis (`domain`). Reads re-confirm
 * an unchanged state every few seconds; a longer gap means the HUD was not observed, so bands never
 * bridge across one. A known POV player gets a highlighted row; each player whose kills the
 * footage's kill feed showed (the POV player, or on a cast whoever the camera was on) gets them as
 * ticks, and the splatted bands those kills opened stand out on the victims' rows.
 */

import { createMemo, For } from "solid-js";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { formatDuration } from "~/utils/duration";
import { abilityImageUrl } from "~/utils/urls";
import { Image, WeaponImage } from "./Image";
import { TIMELINE_PLOT_GUTTER_PX } from "./objective-timeline-utils";
import styles from "./PlayerStatusTimeline.module.css";

/** Consecutive reads further apart than this leave an unknown gap. */
const MAX_BRIDGE_SECONDS = 15;

/** Trailing open band drawn this long past its last confirming read. */
export const PLAYER_STATUS_TAIL_SECONDS = 1;

/**
 * The kill-feed row and the victim's crossed-out icon show together, but either read can land a
 * beat late (an ink burst hiding the feed, the strip's ~1s cadence): the victim's splatted band
 * opening within this much of the kill is that kill's.
 */
const KILL_SPLAT_MAX_LEAD_SECONDS = 4;
const KILL_SPLAT_MAX_LAG_SECONDS = 3;

const PLAYER_SLOTS = [0, 1, 2, 3] as const;

type PlayerFlags = readonly [boolean, boolean, boolean, boolean];

/** One icon-strip read, sides in `[alpha, bravo]` order. */
export interface PlayerStatusTimelineSample {
	/** seconds into the source (video, stream or game) the read was made at */
	t: number;
	special: readonly [PlayerFlags, PlayerFlags];
	dead: readonly [PlayerFlags, PlayerFlags];
}

export interface PlayerStatusTimelineTeam {
	label: string;
	/** weapon per slot in row order; null/absent slots render a placeholder */
	weapons: (MainWeaponId | null)[];
}

/** A player with the kills the footage credits them, highlighted when the footage is their point of view. */
export interface PlayerStatusTimelineKiller {
	side: 0 | 1;
	slot: number;
	kills: readonly PlayerStatusTimelineKill[];
	pov: boolean;
}

export interface PlayerStatusTimelineKill {
	/** seconds on the same axis as the samples */
	t: number;
	/** the splatted player's name; null when unknown */
	name: string | null;
	/** the splatted player's row on the other side; null when unknown */
	victimSlot: number | null;
}

export function PlayerStatusTimeline(props: {
	samples: readonly PlayerStatusTimelineSample[];
	teams: readonly [PlayerStatusTimelineTeam, PlayerStatusTimelineTeam];
	/** x-axis range, shared with the objective chart */
	domain: [number, number];
	killers?: readonly PlayerStatusTimelineKiller[];
}) {
	const { t } = useTranslation(["common"]);
	const sorted = createMemo(() => props.samples.toSorted((a, b) => a.t - b.t));
	const killers = () => props.killers ?? [];

	const min = () => Math.min(props.domain[0], sorted()[0]!.t);
	const range = () => {
		const max = Math.max(
			props.domain[1],
			sorted()[sorted().length - 1]!.t + PLAYER_STATUS_TAIL_SECONDS,
		);
		return Math.max(1, max - min());
	};
	const leftOf = (at: number) => `${((at - min()) / range()) * 100}%`;
	const widthOf = (span: StatusSpan) =>
		`${((span.end - span.start) / range()) * 100}%`;
	const titleOf = (label: string, span: StatusSpan) =>
		`${label} · ${formatDuration(span.start)}–${formatDuration(span.end)}`;
	const killerAt = (side: 0 | 1, slot: number) =>
		killers().find((killer) => killer.side === side && killer.slot === slot);
	const killsOfVictim = (side: 0 | 1, slot: number) =>
		killers()
			.filter((killer) => killer.side !== side)
			.flatMap((killer) => killer.kills)
			.filter((kill) => kill.victimSlot === slot);
	const allKills = () => killers().flatMap((killer) => killer.kills);

	const playerRow = (side: 0 | 1, slot: number) => {
		const deadSpans = createMemo(() =>
			statusSpans(sorted(), (sample) => sample.dead[side][slot]!),
		);
		const specialSpans = createMemo(() =>
			statusSpans(sorted(), (sample) => sample.special[side][slot]!),
		);
		const splattedByPov = createMemo(() =>
			spansOpenedByKills(deadSpans(), killsOfVictim(side, slot)),
		);

		return (
			<div class={styles.row}>
				<div class={styles.slotLabel}>
					<SlotWeapon weaponSplId={props.teams[side].weapons[slot] ?? null} />
				</div>
				<div class={styles.trackArea}>
					<div
						class={[
							styles.track,
							{ [styles.trackPov]: killerAt(side, slot)?.pov },
						]}
					>
						<For each={deadSpans()} keyed={false}>
							{(span, i) => (
								<div
									class={[
										styles.spanDead,
										{ [styles.spanSplattedByPov]: splattedByPov().has(i) },
									]}
									style={{
										left: leftOf(span().start),
										width: widthOf(span()),
									}}
									title={titleOf(
										splattedByPov().has(i)
											? t("common:playerStatusTimeline.splattedByPov")
											: t("common:playerStatusTimeline.splatted"),
										span(),
									)}
								/>
							)}
						</For>
						<For each={specialSpans()} keyed={false}>
							{(span) => (
								<div
									class={styles.spanSpecial}
									style={{
										left: leftOf(span().start),
										width: widthOf(span()),
									}}
									title={titleOf(
										t("common:playerStatusTimeline.specialReady"),
										span(),
									)}
								/>
							)}
						</For>
					</div>
					<For each={killerAt(side, slot)?.kills ?? []} keyed={false}>
						{(kill) => (
							<div
								class={styles.killTick}
								style={{ left: leftOf(kill().t) }}
								title={`${t("common:playerStatusTimeline.kill")} · ${kill().name ?? "?"} · ${formatDuration(kill().t)}`}
							/>
						)}
					</For>
				</div>
			</div>
		);
	};

	return (
		<>
			{sorted().length === 0 ? null : (
				<div
					class={styles.container}
					style={{ "--plot-gutter": `${TIMELINE_PLOT_GUTTER_PX}px` }}
				>
					<div class={styles.legend}>
						<span class={styles.legendItem}>
							<span class={styles.legendSwatchDead} />
							{t("common:playerStatusTimeline.splatted")}
						</span>
						<span class={styles.legendItem}>
							<span class={styles.legendSwatchSpecial} />
							{t("common:playerStatusTimeline.specialReady")}
						</span>
						{allKills().length > 0 ? (
							<span class={styles.legendItem}>
								<span class={styles.legendSwatchKill} />
								{t("common:playerStatusTimeline.kill")}
							</span>
						) : null}
						{allKills().some((kill) => kill.victimSlot !== null) ? (
							<span class={styles.legendItem}>
								<span class={styles.legendSwatchSplattedByPov} />
								{t("common:playerStatusTimeline.splattedByPov")}
							</span>
						) : null}
					</div>
					{([0, 1] as const).map((side) => (
						<div class={styles.team}>
							<div class={styles.teamLabel}>{props.teams[side].label}</div>
							{PLAYER_SLOTS.map((slot) => playerRow(side, slot))}
						</div>
					))}
				</div>
			)}
		</>
	);
}

function SlotWeapon(props: { weaponSplId: MainWeaponId | null }) {
	return (
		<>
			{props.weaponSplId === null ? (
				<Image
					path={abilityImageUrl("UNKNOWN")}
					alt="?"
					size={22}
					class={styles.unknownWeapon}
				/>
			) : (
				<WeaponImage
					weaponSplId={props.weaponSplId}
					variant="badge"
					size={22}
				/>
			)}
		</>
	);
}

interface StatusSpan {
	start: number;
	end: number;
}

/** Indexes of the spans each kill opened: the latest one opening inside the kill's window. */
function spansOpenedByKills(
	spans: readonly StatusSpan[],
	kills: readonly PlayerStatusTimelineKill[],
): Set<number> {
	const opened = new Set<number>();
	for (const kill of kills) {
		const index = spans.findLastIndex(
			(span) =>
				span.start >= kill.t - KILL_SPLAT_MAX_LEAD_SECONDS &&
				span.start <= kill.t + KILL_SPLAT_MAX_LAG_SECONDS,
		);
		if (index !== -1) opened.add(index);
	}
	return opened;
}

/**
 * Contiguous stretches where the flag held true: opens at the first true read, closes at the read
 * showing false, or one second past the last confirmation when the next read is too far away.
 */
export function statusSpans(
	sorted: readonly PlayerStatusTimelineSample[],
	flagOf: (sample: PlayerStatusTimelineSample) => boolean,
): StatusSpan[] {
	const spans: StatusSpan[] = [];
	let start: number | null = null;
	let lastTrueT = 0;
	for (const sample of sorted) {
		const flag = flagOf(sample);
		if (start !== null && sample.t - lastTrueT > MAX_BRIDGE_SECONDS) {
			spans.push({ start, end: lastTrueT + PLAYER_STATUS_TAIL_SECONDS });
			start = null;
		}
		if (flag) {
			start ??= sample.t;
			lastTrueT = sample.t;
		} else if (start !== null) {
			spans.push({ start, end: sample.t });
			start = null;
		}
	}
	if (start !== null)
		spans.push({ start, end: lastTrueT + PLAYER_STATUS_TAIL_SECONDS });
	return spans;
}
