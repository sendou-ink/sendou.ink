/**
 * One game of a session or file, the same card in every view. Collapsed it
 * is one row: mode and stage (plus the X Battle set count the game left),
 * the game's clips, the result and the POV player's K/D/S, then the teams'
 * weapons and, once the game is over, its upload state and coach mode link
 * beside the expand arrow. Expanded it shows the data and
 * nothing interpreted: the scoreboard, the objective + player-status
 * timeline and deaths and kills (each with a ▶ when a clip covers it), and
 * the game's data as a zip to report a misread with.
 */

import clsx from "clsx";
import { createMemo, createSignal, For, Repeat, Show } from "solid-js";
import { Ability } from "~/components/Ability";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { GameTimeline } from "~/components/GameTimeline";
import {
	Image,
	ModeImage,
	OutlinedImage,
	WeaponImage,
} from "~/components/Image";
import {
	ChevronDown,
	Download,
	GraduationCap,
	Play,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { matchScoresFromObjective } from "~/components/objective-timeline-utils";
import { StageBannerBox } from "~/components/StageBannerBox";
import { abilities as ALL_ABILITIES } from "~/modules/in-game-lists/abilities";
import type {
	AbilityWithUnknown,
	ModeShort,
} from "~/modules/in-game-lists/types";
import { downloadBlob } from "~/utils/download";
import { formatDuration, formatMinutesSeconds } from "~/utils/duration";
import {
	abilityImageUrl,
	navIconUrl,
	SENDOU_INK_DISCORD_URL,
} from "~/utils/urls";
import { clipCovers } from "../core/clips/scoring";
import { DEATH_EVENT_TYPE } from "../core/detectors/death/index";
import {
	clipChipLabel,
	lobbyLabel,
	modeLabel,
	stageLabel,
	weaponLabel,
} from "../core/labels";
import type { BuiltMatch } from "../core/match-builder";
import type {
	ScannerMatch,
	ScannerMatchKill,
	ScannerMatchPlayer,
} from "../core/scanner-match";
import { matchResult } from "../core/sessions";
import { xBattleCards } from "../core/x-battle";
import type { ScannerClip } from "../store/clips";
import { utcDay } from "./format";
import {
	displayOrder,
	gameTimelineProps,
	TEAM_LABELS,
	timelineOrigin,
} from "./game-timeline-view";
import styles from "./MatchCard.module.css";
import { matchZip } from "./match-zip";
import type {
	GetFrame,
	GetScanLog,
	ScanEvent,
	SessionKind,
} from "./session-data";
import { type UploadState, UploadStatusButton } from "./UploadStatus";

/** the game score a knockout wins at */
const KO_MATCH_SCORE = 100;

/**
 * Where the match clock starts, to turn a time-left read into time elapsed:
 * Turf War runs 3:00, the ranked modes 5:00 (overtime reads clamp to the end).
 */
const MATCH_CLOCK_SECONDS: Partial<Record<ModeShort, number>> = { TW: 180 };
const DEFAULT_MATCH_CLOCK_SECONDS = 300;

const GEAR_ROWS = 3;
const SLOTS_PER_ROW = 4;

/** the gear row a slot-only main can only sit in; stackables fit anywhere */
const MAIN_ONLY_ROW = new Map<string, number>(
	ALL_ABILITIES.flatMap((ability): [string, number][] =>
		ability.type === "HEAD_MAIN_ONLY"
			? [[ability.name, 0]]
			: ability.type === "CLOTHES_MAIN_ONLY"
				? [[ability.name, 1]]
				: ability.type === "SHOES_MAIN_ONLY"
					? [[ability.name, 2]]
					: [],
	),
);

const PLAYERS_PER_TEAM = 4;

export function MatchCard(props: {
	built: BuiltMatch<ScanEvent>;
	/** 1-based position in the session, oldest first */
	number: number;
	/** stream/file second positions count from */
	originT: number;
	kind: SessionKind;
	/** the scan just formed this match — play the enter animation */
	justFormed: boolean;
	/** false while the match is still being scanned: no expand button yet */
	expandable: boolean;
	/** null when the session's matches never upload */
	upload: UploadState | null;
	/** the clips this game produced, best first */
	clips: readonly ScannerClip[];
	/** coach mode opened at this game; null: no link */
	coachHref: string | null;
	onPlayClip: (clip: ScannerClip) => void;
	getFrame: (event: ScanEvent) => GetFrame | undefined;
	/** the log of the scan the game came from, for its Game data; absent where scans keep none (live) */
	getScanLog?: GetScanLog;
}) {
	const match = () => props.built.match;
	const [expanded, setExpanded] = createSignal(false);
	// fixed at mount: re-rendering must not cut the animation short
	const enter = createMemo<boolean>((fixed) => fixed ?? props.justFormed);
	const flash = createMemo<{
		uploadKind: UploadState["kind"] | null;
		flash: "uploaded" | "failed" | null;
	}>((previous) => {
		const uploadKind = props.upload?.kind ?? null;
		if (!previous) return { uploadKind, flash: null };
		if (previous.uploadKind === uploadKind) return previous;
		return {
			uploadKind,
			flash:
				uploadKind === "uploaded" || uploadKind === "failed"
					? uploadKind
					: null,
		};
	});

	const result = () => matchResult(props.built);
	const pov = () => povPlayer(match());
	const scannedAt = () =>
		props.built.sources.find((event) => event.detectedAt !== undefined)
			?.detectedAt;
	const meta = () => {
		const setCount = xBattleCards(props.built.sources).count;
		return [
			match().lobby !== null && match().lobby !== "PRIVATE"
				? lobbyLabel(match().lobby)
				: null,
			setCount ? `Set ${setCount.wins ?? "?"}–${setCount.losses ?? "?"}` : null,
			match().replayCode,
			match().cast ? "cast" : null,
		]
			.filter(Boolean)
			.join(" · ");
	};

	const className = () =>
		clsx(styles.matchCard, {
			[styles.enter]: enter(),
			[styles.flashUploaded]: flash().flash === "uploaded",
			[styles.flashFailed]: flash().flash === "failed",
		});

	const head = () => (
		<div class={styles.head}>
			<div class={styles.main}>
				<div class={clsx(styles.numberColumn, "line-height-tight")}>
					<span class={styles.number}>Game {props.number}</span>
					{props.kind === "vod" ? (
						match().startsAt !== null ? (
							<span class={styles.scannedAt}>
								{formatDuration(match().startsAt! - props.originT)}
							</span>
						) : null
					) : scannedAt() !== undefined ? (
						<LocaleTime
							date={Temporal.Instant.fromEpochMilliseconds(scannedAt()!)}
							options={{ timeStyle: "short" }}
							class={styles.scannedAt}
						/>
					) : null}
				</div>
				{match().mode !== null ? (
					<ModeImage mode={match().mode!} size={26} class={styles.mode} />
				) : null}
				<div class={styles.headline}>
					<div class={styles.title}>
						{modeLabel(match().mode) ? (
							<span class={styles.modeName}>{modeLabel(match().mode)}</span>
						) : null}
						<span class={styles.stage}>
							{stageLabel(match().stage) ?? "Unknown stage"}
						</span>
					</div>
					{meta() ? <div class={styles.meta}>{meta()}</div> : null}
				</div>
				<div class={styles.side}>
					{props.clips.length > 0 ? (
						<span class={styles.clips}>
							<For each={props.clips} keyed={(clip) => clip.id}>
								{(clip) => (
									<button
										type="button"
										class={styles.clipChip}
										onClick={() => props.onPlayClip(clip())}
									>
										<Play size={11} aria-hidden="true" />
										{clipChipLabel(clip())}
										{clip().time !== null
											? ` · ${formatMinutesSeconds(elapsed(match().mode, clip().time!))}`
											: null}
									</button>
								)}
							</For>
						</span>
					) : null}
					<Score match={match()} result={result()} />
					<Show when={pov()}>
						{(player) => (
							<span class={styles.kds}>
								{player().ka ?? "?"}/{player().d ?? "?"}/{player().s ?? "?"}
							</span>
						)}
					</Show>
				</div>
			</div>
			<div class={styles.foot}>
				<TeamWeapons match={match()} />
				{props.expandable ? (
					<span class={styles.footEnd}>
						<Show when={props.upload}>
							{(upload) => (
								<UploadStatusButton state={upload()} class={styles.circle} />
							)}
						</Show>
						<Show when={props.coachHref}>
							{(coachHref) => (
								<LinkButton
									to={coachHref()}
									variant="minimal"
									size="small"
									shape="circle"
									icon={<GraduationCap />}
									class={styles.circle}
									aria-label="Open in coach mode"
								/>
							)}
						</Show>
						<SendouButton
							variant="minimal"
							size="small"
							shape="circle"
							icon={<ChevronDown />}
							class={clsx(styles.circle, styles.expand, {
								[styles.expanded]: expanded(),
							})}
							aria-expanded={expanded() ? "true" : "false"}
							aria-label={expanded() ? "Hide details" : "Show details"}
							onClick={() => setExpanded(!expanded())}
						/>
					</span>
				) : null}
			</div>
		</div>
	);

	return (
		<div class={styles.group}>
			{match().stage !== null ? (
				<StageBannerBox stageId={match().stage!} class={className()}>
					{head()}
				</StageBannerBox>
			) : (
				<div class={className()}>{head()}</div>
			)}
			{expanded() && props.expandable ? (
				<div class={styles.details}>
					<div class={styles.summary}>
						<Scoreboard match={match()} result={result()} />
						{match().objective || match().playerStatus ? (
							<GameTimeline
								{...gameTimelineProps(
									match(),
									timelineOrigin(match()),
									TEAM_LABELS,
								)}
							/>
						) : null}
						<DeathsAndKills
							built={props.built}
							clips={props.clips}
							onPlayClip={props.onPlayClip}
						/>
						<ReportData
							built={props.built}
							clips={props.clips}
							getFrame={props.getFrame}
							getScanLog={props.getScanLog}
							fileName={`scanner-${scannedAt() !== undefined ? utcDay(scannedAt()!) : props.kind}-game-${props.number}.zip`}
						/>
					</div>
				</div>
			) : null}
		</div>
	);
}

function povPlayer(match: ScannerMatch): ScannerMatchPlayer | undefined {
	return match.pov
		? match.teams[match.pov.team].players[match.pov.index]
		: undefined;
}

/** time elapsed on the match clock from a time-left reading */
function elapsed(mode: ModeShort | null, timeLeft: number): number {
	const clockStart =
		(mode !== null ? MATCH_CLOCK_SECONDS[mode] : undefined) ??
		DEFAULT_MATCH_CLOCK_SECONDS;
	return Math.max(0, clockStart - timeLeft);
}

function Score(props: { match: ScannerMatch; result: "win" | "loss" | null }) {
	const objectiveScores = () =>
		matchScoresFromObjective(props.match.objective?.samples ?? []);
	const order = () => displayOrder(props.match);
	const scores = () => props.match.matchScores ?? [null, null];
	return (
		<Show
			when={props.match.matchScores !== null || props.match.winner !== null}
		>
			<span class={styles.score}>
				{props.result ? (
					<span class={props.result === "win" ? styles.win : styles.loss}>
						{props.result === "win" ? "WIN" : "LOSS"}
					</span>
				) : null}
				{props.match.matchScores !== null ||
				objectiveScores().some((s) => s !== null) ? (
					<span class={styles.scoreNumbers}>
						{scoreLabel(scores()[order()[0]], objectiveScores()[order()[0]])}
						<span class={styles.scoreDash}>–</span>
						{scoreLabel(scores()[order()[1]], objectiveScores()[order()[1]])}
					</span>
				) : null}
			</span>
		</Show>
	);
}

/**
 * A 100 only happens on a knockout, shown the way players say it. A knockout's
 * loser gets no score, so the objective counter's last read stands in —
 * parenthesized, since the scan may have lost sight of the counter early.
 */
function scoreLabel(
	score: number | null,
	objectiveScore: number | null,
): string {
	if (score !== null && score > 0) {
		return score === KO_MATCH_SCORE ? "KO" : String(score);
	}
	if (objectiveScore !== null) {
		return objectiveScore === KO_MATCH_SCORE ? "(KO)" : `(${objectiveScore})`;
	}
	return score === null ? "?" : String(score);
}

/** Both teams' weapons, always four a side: a slot the scan never read shows a ?. */
function TeamWeapons(props: { match: ScannerMatch }) {
	return (
		<span class={styles.teamWeapons}>
			<For each={displayOrder(props.match)}>
				{(team, side) => (
					<span class={styles.weaponRow}>
						{side() === 1 ? <span class={styles.vs}>vs</span> : null}
						<Repeat count={PLAYERS_PER_TEAM}>
							{(index) => {
								const weaponId = () =>
									props.match.teams[team].players[index]?.weaponId ?? null;
								const isPov = () =>
									props.match.pov?.team === team &&
									props.match.pov.index === index;
								return (
									<CircleBackdrop
										class={clsx(styles.weaponBackdrop, {
											[styles.pov]: isPov(),
										})}
									>
										{weaponId() !== null ? (
											<WeaponImage
												weaponSplId={weaponId()!}
												variant="badge"
												size={32}
											/>
										) : (
											<UnreadWeaponImage />
										)}
									</CircleBackdrop>
								);
							}}
						</Repeat>
					</span>
				)}
			</For>
		</span>
	);
}

function UnreadWeaponImage(props: { size?: number }) {
	return (
		<OutlinedImage
			path={abilityImageUrl("UNKNOWN")}
			alt="weapon not read"
			title="weapon not read"
			size={props.size ?? 32}
		/>
	);
}

function Scoreboard(props: {
	match: ScannerMatch;
	result: "win" | "loss" | null;
}) {
	return (
		<Show when={!props.match.teams.every((team) => team.players.length === 0)}>
			<div class={styles.scoreboard}>
				{displayOrder(props.match).map((team, side) => (
					<div class={styles.team}>
						<div class={styles.teamHeading}>
							{TEAM_LABELS[side]}
							{props.match.winner === team ? " · WIN" : null}
							{props.result === null && props.match.pov?.team === team
								? " · you"
								: null}
						</div>
						<table class={styles.players}>
							<tbody>
								{props.match.teams[team].players.map((player, index) => {
									const isPov =
										props.match.pov?.team === team &&
										props.match.pov.index === index;
									return (
										<tr>
											<td class={styles.weaponCell}>
												<CircleBackdrop
													class={clsx(styles.weaponBackdrop, {
														[styles.pov]: isPov,
													})}
												>
													{player.weaponId !== null ? (
														<WeaponImage
															weaponSplId={player.weaponId}
															variant="build"
															size={36}
														/>
													) : (
														<UnreadWeaponImage size={36} />
													)}
												</CircleBackdrop>
											</td>
											<td class={clsx(styles.name, "truncate")}>
												{player.name ?? "?"}
											</td>
											<td>
												<PlayerAbilities abilities={player.abilities} />
											</td>
											<td class={styles.num}>
												{player.ka ?? "?"}/{player.d ?? "?"}/{player.s ?? "?"}
											</td>
											<td class={styles.num}>
												{player.paint !== null ? `${player.paint}p` : ""}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				))}
			</div>
		</Show>
	);
}

interface DeathRow {
	t: number;
	timeLeft: number | null;
	label: string;
}

/** The POV player's deaths (off the death overlays) and kills (off the kill feed), each with its clip. */
function DeathsAndKills(props: {
	built: BuiltMatch<ScanEvent>;
	clips: readonly ScannerClip[];
	onPlayClip: (clip: ScannerClip) => void;
}) {
	const match = () => props.built.match;
	const deaths = createMemo((): DeathRow[] =>
		props.built.sources
			.filter((event) => event.type === DEATH_EVENT_TYPE)
			.map((event) => {
				const { data } = event;
				return {
					t: event.t,
					timeLeft: matchClockAt(match(), event.t),
					label:
						weaponLabel(data.weaponType, data.weaponId) ?? data.name ?? "?",
				};
			}),
	);
	const kills = () => match().kills ?? [];
	const clipAt = (t: number) => props.clips.find((clip) => clipCovers(clip, t));

	return (
		<Show when={deaths().length > 0 || kills().length > 0}>
			<div class={styles.deathsKills}>
				<div class={styles.column}>
					<div class={styles.columnHeading}>Deaths · {deaths().length}</div>
					{deaths().map((death) => (
						<div class={styles.row}>
							<span class={styles.clock}>
								{death.timeLeft !== null
									? formatMinutesSeconds(elapsed(match().mode, death.timeLeft))
									: "–:––"}
							</span>
							<span class={clsx(styles.rowLabel, "truncate")}>
								{death.label}
							</span>
							<PlayButton
								clip={clipAt(death.t)}
								onPlayClip={props.onPlayClip}
							/>
						</div>
					))}
				</div>
				<div class={styles.column}>
					<div class={styles.columnHeading}>Kills · {kills().length}</div>
					{groupKills(kills()).map((group) => (
						<div class={styles.row}>
							<span class={styles.clock}>
								{group[0]!.time !== null
									? formatMinutesSeconds(elapsed(match().mode, group[0]!.time))
									: "–:––"}
							</span>
							<span class={clsx(styles.rowLabel, "truncate")}>
								{group.map((kill) => kill.name ?? "?").join(" · ")}
								{group.length > 1 ? (
									<span class={styles.streak}> {group.length}k</span>
								) : null}
							</span>
							<PlayButton
								clip={clipAt(group.at(-1)!.t)}
								onPlayClip={props.onPlayClip}
							/>
						</div>
					))}
				</div>
			</div>
		</Show>
	);
}

/** kills within a few seconds of each other read as one line */
const KILL_GROUP_GAP_S = 6;

function groupKills(kills: readonly ScannerMatchKill[]): ScannerMatchKill[][] {
	const groups: ScannerMatchKill[][] = [];
	for (const kill of kills) {
		const group = groups.at(-1);
		if (group && kill.t - group.at(-1)!.t <= KILL_GROUP_GAP_S) group.push(kill);
		else groups.push([kill]);
	}
	return groups;
}

function PlayButton(props: {
	clip: ScannerClip | undefined;
	onPlayClip: (clip: ScannerClip) => void;
}) {
	return (
		<Show when={props.clip} fallback={<span class={styles.playSlot} />}>
			{(clip) => (
				<button
					type="button"
					class={clsx(styles.playSlot, styles.playButton)}
					aria-label="Play clip"
					onClick={() => props.onPlayClip(clip())}
				>
					<Play size={12} aria-hidden="true" />
				</button>
			)}
		</Show>
	);
}

/**
 * The match timer's reading at stream time `t`, projected from the nearest
 * read that carried one (counter, status strip or kill feed); null when the
 * match had no timed read.
 */
function matchClockAt(match: ScannerMatch, t: number): number | null {
	const timed = [
		...(match.objective?.samples ?? []),
		...(match.playerStatus?.samples ?? []),
		...(match.kills ?? []),
	].filter((sample) => sample.time !== null);
	if (timed.length === 0) return null;
	const nearest = timed.reduce((best, sample) =>
		Math.abs(sample.t - t) < Math.abs(best.t - t) ? sample : best,
	);
	return Math.max(0, nearest.time! - (t - nearest.t));
}

/**
 * A player's mains in head/clothes/shoes order, then a build button when
 * every slot was read. The POV player's full gear comes from the
 * personal-results screen, an enemy's from the death overlay when they
 * splatted you, everyone else's mains from the minimap cards.
 */
function PlayerAbilities(props: {
	abilities: AbilityWithUnknown[][] | undefined;
}) {
	const rows = () => gearRows(props.abilities ?? []);
	const fullBuild = () =>
		rows().every((row) => row?.length === SLOTS_PER_ROW)
			? (rows() as AbilityWithUnknown[][])
			: null;
	return (
		<Show when={props.abilities && props.abilities.length > 0}>
			<div class={styles.abilities}>
				{rows().map((row) =>
					row?.[0] ? (
						<Ability ability={row[0]} size="SUBTINY" />
					) : (
						<span class={styles.abilitySlot} />
					),
				)}
				<Show when={fullBuild()}>
					{(build) => (
						<SendouPopover
							popoverClassName={styles.buildPopover}
							trigger={
								<WithTriggerProps>
									{(trigger) => (
										<button
											type="button"
											class={styles.buildButton}
											aria-label="Show build"
											{...trigger}
										>
											<Image path={navIconUrl("builds")} alt="" size={20} />
										</button>
									)}
								</WithTriggerProps>
							}
						>
							<div class={styles.buildGrid}>
								{build().flatMap((row) =>
									row.map((ability, slot) => (
										<Ability
											ability={ability}
											size={slot === 0 ? "MAIN" : "SUB"}
										/>
									)),
								)}
							</div>
						</SendouPopover>
					)}
				</Show>
			</div>
		</Show>
	);
}

/**
 * Rows in head/clothes/shoes order. A read lists rows as they were seen, but
 * a slot-only main (Respawn Punisher is clothes only, Stealth Jump shoes
 * only) pins its row to that gear; the other rows take the free slots in
 * their read order.
 */
function gearRows(
	abilities: readonly AbilityWithUnknown[][],
): (AbilityWithUnknown[] | undefined)[] {
	const rows: (AbilityWithUnknown[] | undefined)[] = [
		undefined,
		undefined,
		undefined,
	];
	const loose: AbilityWithUnknown[][] = [];
	for (const row of abilities.slice(0, GEAR_ROWS)) {
		const pinned = row[0] === undefined ? undefined : MAIN_ONLY_ROW.get(row[0]);
		if (pinned !== undefined && rows[pinned] === undefined) rows[pinned] = row;
		else loose.push(row);
	}
	for (const row of loose) {
		const free = rows.indexOf(undefined);
		if (free === -1) break;
		rows[free] = row;
	}
	return rows;
}

/** The game's frames and raw reads as a zip, what a misread is reported with. */
function ReportData(props: {
	built: BuiltMatch<ScanEvent>;
	clips: readonly ScannerClip[];
	getFrame: (event: ScanEvent) => GetFrame | undefined;
	getScanLog?: GetScanLog;
	fileName: string;
}) {
	const [zipping, setZipping] = createSignal(false);

	const download = async () => {
		setZipping(true);
		const { built, clips, getFrame, fileName } = props;
		// the frames and reads are worth sending without the log
		await (props.getScanLog?.() ?? Promise.resolve(undefined))
			.catch(() => undefined)
			.then((scanLog) => matchZip(built, getFrame, clips, scanLog))
			.then((zip) =>
				downloadBlob(
					fileName,
					new Blob([zip as Uint8Array<ArrayBuffer>], {
						type: "application/zip",
					}),
				),
			)
			.finally(() => setZipping(false));
	};

	return (
		<div class={clsx(styles.report, "text-xs text-lighter")}>
			<SendouButton
				variant="minimal"
				size="small"
				icon={<Download />}
				isDisabled={zipping()}
				onClick={() => void download()}
			>
				Game data
			</SendouButton>
			<span>
				Something read wrong? Send this file on{" "}
				<a href={SENDOU_INK_DISCORD_URL} target="_blank" rel="noreferrer">
					Discord
				</a>
				.
			</span>
		</div>
	);
}
