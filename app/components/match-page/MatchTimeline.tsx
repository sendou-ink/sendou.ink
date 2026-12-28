import type { JSX } from "@solidjs/web";
import {
	createMemo,
	createSignal,
	For,
	Loading,
	Match,
	Show,
	Switch,
} from "solid-js";
import {
	ArrowRight,
	ChevronDown,
	ExternalLink,
	Gauge,
	MousePointerClick,
	RefreshCcw,
	TrendingUp,
	Users,
	X,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import type {
	GroupSkillDifference,
	UserSkillDifference,
} from "~/features/sendouq-match/core/SkillDifference";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { abilities } from "~/modules/in-game-lists/abilities";
import { shortStageName } from "~/modules/in-game-lists/stage-ids";
import type {
	AbilityWithUnknown,
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import type { CommonUser } from "~/utils/kysely.server";
import { abilityImageUrl, navIconUrl, nintendoReplayUrl } from "~/utils/urls";
import { Ability } from "../Ability";
import { Avatar } from "../Avatar";
import { SendouButton } from "../elements/Button";
import { SendouPopover } from "../elements/Popover";
import { GameTimeline } from "../GameTimeline";
import { Image, ModeImage, StageImage, WeaponImage } from "../Image";
import type { ObjectiveTimelineEvent } from "../ObjectiveTimeline";
import type { PlayerStatusTimelineSample } from "../PlayerStatusTimeline";
import { SpDelta } from "../SpDelta";
import styles from "./MatchTimeline.module.css";
import { type InferredSubstitution, inferSubstitutions } from "./utils";
import type { WeaponPoolWeapon } from "./WeaponPool";
import { WeaponPool } from "./WeaponPool";

const LONG_TEAM_NAME_THRESHOLD = 16;

/** Ingested team scores run 0-100; a knockout shows as 100 for the winner. */
const SCOREBOARD_KO_SCORE = 100;

const ABILITY_NAMES: ReadonlySet<string> = new Set(
	abilities.map((ability) => ability.name),
);

type MatchSide = "ALPHA" | "BRAVO";

interface TimelineTeam {
	name: string;
	avatar?: string;
}

interface TimelineScoreboardPlayer {
	name: string;
	weaponSplId: MainWeaponId | null;
	ka: number | null;
	d: number | null;
	s: number | null;
	paint: number | null;
	/** [head, clothes, shoes] ability rows (main + subs) as ability codes */
	abilities?: string[][];
}

interface TimelineReplay {
	code: string;
	/** in-game name of the player whose POV the replay is, null when unknown */
	playerName: string | null;
}

/** [alpha, bravo] samples charted above a scoreboard's stats tables. */
interface TimelineScoreboardTimelines {
	/** objective-counter reads */
	objective?: ObjectiveTimelineEvent[];
	/** per-player splat/special bands */
	playerStatus?: PlayerStatusTimelineSample[];
}

export interface TimelineMap {
	stageId: StageId;
	mode: ModeShort;
	timestamp: number;
	winner: MatchSide;
	rosters: {
		alpha: CommonUser[];
		bravo: CommonUser[];
	};
	weapons?: {
		alpha: WeaponPoolWeapon[];
		bravo: WeaponPoolWeapon[];
	};
	/** Whether the game ended in a knockout. Undefined if not collected. */
	ko?: boolean;
	/** Side that picked this map (counterpick / postGame map PICK), shown as a click indicator. */
	pickedBy?: MatchSide;
	/** Ingested end-of-game scoreboard, an expandable stats section below the map row. */
	scoreboard?: {
		/** [alpha, bravo] on the ingested 0-100 scale (100 = knockout) */
		scores: [number | null, number | null];
		/** [alpha, bravo] scores implied by the last objective-counter reads */
		objectiveScores: [number | null, number | null];
		alpha: TimelineScoreboardPlayer[];
		bravo: TimelineScoreboardPlayer[];
		/** Read once the section is expanded. Undefined if the game has none. */
		timelines?: () =>
			| TimelineScoreboardTimelines
			| Promise<TimelineScoreboardTimelines>;
		/** replays of the game players uploaded that can still be watched */
		replays?: TimelineReplay[];
	};
}

interface TimelineSpMember {
	user: CommonUser;
	skillDifference: UserSkillDifference;
}

export interface TimelineSpChanges {
	alpha: {
		members: TimelineSpMember[];
		skillDifference?: GroupSkillDifference;
	};
	bravo: {
		members: TimelineSpMember[];
		skillDifference?: GroupSkillDifference;
	};
}

export interface TimelinePickBanEvent {
	/** "PICK" covers MODE_PICK (and the rare trailing-bucket map PICK); "BAN" covers map and mode bans. */
	kind: "PICK" | "BAN";
	/** Consecutive events of the same kind get merged into one row, regardless of side. */
	alphaEntries: Array<{ stageId?: StageId; mode?: ModeShort }>;
	bravoEntries: Array<{ stageId?: StageId; mode?: ModeShort }>;
}

export interface MatchTimelineProps {
	teams: { alpha: TimelineTeam; bravo: TimelineTeam };
	score?: { alpha: number; bravo: number };
	maps: TimelineMap[];
	spChanges?: TimelineSpChanges;
	/** only the team + score header, no per-map rows or SP section */
	compact?: boolean;
	/** renders a LIVE label under the score */
	isOngoing?: boolean;
	/**
	 * Pick/ban events keyed by the slot they precede, length `maps.length + 1`. Bucket `i` renders
	 * above map row `i`; the trailing bucket after the last row (events after the latest result).
	 */
	pickBanRowsBySlot?: TimelinePickBanEvent[][];
}

export function MatchTimeline(props: MatchTimelineProps) {
	return (
		<div class={styles.root}>
			<TimelineHeader
				teams={props.teams}
				score={props.score}
				maps={props.maps}
				isOngoing={props.isOngoing ?? false}
			/>
			{props.compact ? null : (
				<For each={props.maps} keyed={false}>
					{(map, i) => (
						<div class="contents">
							<For each={props.pickBanRowsBySlot?.[i] ?? []} keyed={false}>
								{(event) => <TimelinePickBanRow event={event()} />}
							</For>
							<For
								each={
									i > 0
										? inferSubstitutions(
												props.maps[i - 1].rosters,
												map().rosters,
											)
										: []
								}
								keyed={false}
							>
								{(sub) => <TimelineSubstitutionRow substitution={sub()} />}
							</For>
							<TimelineMapRow map={map()} teams={props.teams} />
						</div>
					)}
				</For>
			)}
			<Show when={!props.compact ? props.pickBanRowsBySlot : undefined}>
				{(pickBanRowsBySlot) => (
					<For
						each={pickBanRowsBySlot()[props.maps.length] ?? []}
						keyed={false}
					>
						{(event) => <TimelinePickBanRow event={event()} />}
					</For>
				)}
			</Show>
			<Show when={!props.compact ? props.spChanges : undefined}>
				{(spChanges) => <TimelineSpSection spChanges={spChanges()} />}
			</Show>
		</div>
	);
}

function TimelineHeader(
	props: Pick<MatchTimelineProps, "teams" | "score" | "maps" | "isOngoing">,
) {
	const { t } = useTranslation(["q"]);
	const initialRosters = () => props.maps[0]?.rosters;

	return (
		<div class={styles.header}>
			<div class={styles.headerTeam}>
				<div
					class={[
						styles.headerTeamName,
						{
							[styles.headerTeamNameLong]:
								props.teams.alpha.name.length > LONG_TEAM_NAME_THRESHOLD,
						},
					]}
				>
					{props.teams.alpha.name}
				</div>
				<Show when={initialRosters()}>
					{(rosters) => (
						<div class={styles.headerAvatars}>
							<For each={rosters().alpha} keyed={(user) => user.id}>
								{(user) => <Avatar user={user()} size="xxs" />}
							</For>
						</div>
					)}
				</Show>
			</div>
			<div class={styles.headerScore}>
				<Show when={props.score}>
					{(score) => (
						<span class={styles.headerScoreValue}>
							{score().alpha}-{score().bravo}
						</span>
					)}
				</Show>
				{props.isOngoing ? (
					<span class={styles.headerScoreLive}>
						{t("q:match.timeline.ongoing")}
					</span>
				) : null}
			</div>
			<div class={[styles.headerTeam, styles.headerTeamBravo]}>
				<div
					class={[
						styles.headerTeamName,
						{
							[styles.headerTeamNameLong]:
								props.teams.bravo.name.length > LONG_TEAM_NAME_THRESHOLD,
						},
					]}
				>
					{props.teams.bravo.name}
				</div>
				<Show when={initialRosters()}>
					{(rosters) => (
						<div class={styles.headerAvatars}>
							<For each={rosters().bravo} keyed={(user) => user.id}>
								{(user) => <Avatar user={user()} size="xxs" />}
							</For>
						</div>
					)}
				</Show>
			</div>
		</div>
	);
}

function TimelineMapRow(props: {
	map: TimelineMap;
	teams: MatchTimelineProps["teams"];
}) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div class={styles.mapEvent}>
			<div class={styles.mapSide}>
				<SideResult
					result={props.map.winner === "ALPHA" ? "WIN" : "LOSS"}
					isKo={props.map.ko && props.map.winner === "ALPHA"}
					scoreboardScore={props.map.scoreboard?.scores[0]}
					objectiveScore={props.map.scoreboard?.objectiveScores[0]}
					weapons={props.map.weapons?.alpha}
					isPicked={props.map.pickedBy === "ALPHA"}
				/>
			</div>
			<div class={styles.mapCenter}>
				<LocaleTime
					date={new Date(props.map.timestamp)}
					options={{ hour: "numeric", minute: "numeric" }}
					class={styles.mapTimestamp}
				/>
				<StageImage
					stageId={props.map.stageId}
					width={80}
					class={styles.mapStageImage}
				/>
				<div class={styles.mapLabel}>
					<ModeImage mode={props.map.mode} size={14} />
					<span>
						{shortStageName(t(`game-misc:STAGE_${props.map.stageId}`))}
					</span>
				</div>
			</div>
			<div class={[styles.mapSide, styles.mapSideBravo]}>
				<SideResult
					result={props.map.winner === "BRAVO" ? "WIN" : "LOSS"}
					isKo={props.map.ko && props.map.winner === "BRAVO"}
					scoreboardScore={props.map.scoreboard?.scores[1]}
					objectiveScore={props.map.scoreboard?.objectiveScores[1]}
					weapons={props.map.weapons?.bravo}
					isPicked={props.map.pickedBy === "BRAVO"}
				/>
			</div>
			<Show when={props.map.scoreboard}>
				{(scoreboard) => (
					<TimelineScoreboardSection
						scoreboard={scoreboard()}
						teams={props.teams}
					/>
				)}
			</Show>
		</div>
	);
}

function SideResult(props: {
	result: "WIN" | "LOSS";
	isKo?: boolean;
	/** ingested 0-100 team score (100 = knockout) */
	scoreboardScore?: number | null;
	/** 0-100 team score implied by the last objective-counter read */
	objectiveScore?: number | null;
	weapons?: WeaponPoolWeapon[];
	isPicked?: boolean;
}) {
	const { t } = useTranslation(["q"]);
	const score = () =>
		resolveSideScore(props.scoreboardScore, props.objectiveScore);

	return (
		<div class={styles.sideResult}>
			<div class={styles.resultHeaderGroup}>
				<div class={styles.resultHeader}>
					{props.isPicked ? (
						<ExplainerIcon
							icon={
								<MousePointerClick
									size={14}
									class={props.result === "WIN" ? "text-success" : "text-error"}
								/>
							}
							description={t("q:match.timeline.explainer.picked")}
						/>
					) : null}
					<span
						class={[
							styles.resultLabel,
							props.result === "WIN" ? "text-success" : "text-error",
						]}
					>
						{props.result === "WIN"
							? t("q:match.timeline.win")
							: t("q:match.timeline.loss")}
					</span>
					{props.isKo && score() === null ? (
						<span class={styles.resultPoints}>{t("q:match.action.ko")}</span>
					) : null}
				</div>
				<Show when={score()}>
					{(sideScore) => <ResultPoints score={sideScore()} />}
				</Show>
			</div>
			<Show when={props.weapons}>
				{(weapons) => <WeaponPool weapons={weapons()} />}
			</Show>
		</div>
	);
}

interface SideScore {
	/** 0-100 (100 = knockout) */
	value: number;
	/** read off the objective counter rather than the results screen */
	fromObjective: boolean;
}

/** A knockout's loser has no reported score, so prefer the objective counter read over a scoreless 0. */
function resolveSideScore(
	scoreboardScore?: number | null,
	objectiveScore?: number | null,
): SideScore | null {
	if (typeof scoreboardScore === "number" && scoreboardScore > 0) {
		return { value: scoreboardScore, fromObjective: false };
	}
	if (typeof objectiveScore === "number") {
		return { value: objectiveScore, fromObjective: true };
	}
	if (typeof scoreboardScore === "number") {
		return { value: scoreboardScore, fromObjective: false };
	}

	return null;
}

function ResultPoints(props: { score: SideScore }) {
	const { t } = useTranslation(["q"]);

	return (
		<span class={styles.resultPoints}>
			{props.score.value === SCOREBOARD_KO_SCORE
				? t("q:match.action.ko")
				: props.score.fromObjective
					? `(${props.score.value})`
					: t("q:match.timeline.points", { points: props.score.value })}
		</span>
	);
}

function TimelineScoreboardSection(props: {
	scoreboard: NonNullable<TimelineMap["scoreboard"]>;
	teams: MatchTimelineProps["teams"];
}) {
	const { t } = useTranslation(["q"]);
	const [isExpanded, setIsExpanded] = createSignal(false);
	const replays = () => props.scoreboard.replays ?? [];

	return (
		<div class={styles.scoreboard}>
			<button
				type="button"
				class={styles.scoreboardToggle}
				onClick={() => setIsExpanded(!isExpanded())}
				aria-expanded={isExpanded() ? "true" : "false"}
			>
				{replays().length > 0
					? t("q:match.timeline.detailsAndReplays")
					: t("q:match.timeline.details")}
				<ChevronDown
					size={14}
					class={
						isExpanded()
							? `${styles.scoreboardChevron} ${styles.scoreboardChevronOpen}`
							: styles.scoreboardChevron
					}
				/>
			</button>
			{isExpanded() ? (
				<div class={styles.scoreboardPanel}>
					{replays().length > 0 ? (
						<ScoreboardReplays replays={replays()} />
					) : null}
					<Show when={props.scoreboard.timelines}>
						<Loading
							fallback={<div class={styles.scoreboardTimelinesLoading} />}
						>
							<ScoreboardTimelines
								scoreboard={props.scoreboard}
								teams={props.teams}
							/>
						</Loading>
					</Show>
					<div class={styles.scoreboardTables}>
						<ScoreboardTable
							name={props.teams.alpha.name}
							players={props.scoreboard.alpha}
						/>
						<ScoreboardTable
							name={props.teams.bravo.name}
							players={props.scoreboard.bravo}
						/>
					</div>
				</div>
			) : null}
		</div>
	);
}

function ScoreboardTimelines(props: {
	scoreboard: NonNullable<TimelineMap["scoreboard"]>;
	teams: MatchTimelineProps["teams"];
}) {
	const timelines = createMemo(() => props.scoreboard.timelines?.());

	return (
		<GameTimeline
			objectiveEvents={timelines()?.objective}
			playerStatusSamples={timelines()?.playerStatus}
			teams={[
				{
					label: props.teams.alpha.name,
					weapons: props.scoreboard.alpha.map((player) => player.weaponSplId),
				},
				{
					label: props.teams.bravo.name,
					weapons: props.scoreboard.bravo.map((player) => player.weaponSplId),
				},
			]}
		/>
	);
}

function ScoreboardTable(props: {
	name: string;
	players: TimelineScoreboardPlayer[];
}) {
	const { t } = useTranslation(["q"]);

	return (
		<table class={styles.scoreboardTable}>
			<thead>
				<tr class={styles.scoreboardHeaderRow}>
					<th class={styles.scoreboardWeaponColumn} />
					<th scope="col" class={[styles.scoreboardTeamName, "truncate"]}>
						{props.name}
					</th>
					<th scope="col" class={styles.scoreboardStatHeader}>
						{t("q:match.timeline.stats.paint")}
					</th>
					<th scope="col" class={styles.scoreboardStatHeader}>
						{t("q:match.timeline.stats.kills")}
					</th>
					<th scope="col" class={styles.scoreboardStatHeader}>
						{t("q:match.timeline.stats.deaths")}
					</th>
					<th scope="col" class={styles.scoreboardStatHeader}>
						{t("q:match.timeline.stats.specials")}
					</th>
					<th class={styles.scoreboardBuildColumn} />
				</tr>
			</thead>
			<tbody>
				<For each={props.players} keyed={false}>
					{(player) => (
						<tr class={styles.scoreboardPlayerRow}>
							<td class={styles.scoreboardWeaponCell}>
								{player().weaponSplId !== null ? (
									<WeaponImage
										weaponSplId={player().weaponSplId!}
										variant="badge"
										size={28}
									/>
								) : (
									<Image
										path={abilityImageUrl("UNKNOWN")}
										alt="?"
										size={28}
										class={styles.scoreboardUnknownWeapon}
									/>
								)}
							</td>
							<th scope="row" class={[styles.scoreboardPlayerName, "truncate"]}>
								{player().name}
							</th>
							<td class={styles.scoreboardStat}>
								{player().paint !== null
									? t("q:match.timeline.points", { points: player().paint })
									: "–"}
							</td>
							<td class={styles.scoreboardStat}>{player().ka ?? "–"}</td>
							<td class={styles.scoreboardStat}>{player().d ?? "–"}</td>
							<td class={styles.scoreboardStat}>{player().s ?? "–"}</td>
							<td class={styles.scoreboardBuildCell}>
								<Show
									when={
										player().abilities && player().abilities!.length > 0
											? player().abilities
											: undefined
									}
								>
									{(buildAbilities) => (
										<ScoreboardBuildPopover abilities={buildAbilities()} />
									)}
								</Show>
							</td>
						</tr>
					)}
				</For>
			</tbody>
		</table>
	);
}

function ScoreboardReplays(props: { replays: TimelineReplay[] }) {
	const { t } = useTranslation(["q"]);

	return (
		<div class={styles.scoreboardReplays}>
			<span class={styles.scoreboardReplaysLabel}>
				{t("q:match.timeline.replays")}
			</span>
			<For each={props.replays} keyed={(replay) => replay.code}>
				{(replay) => (
					<a
						href={nintendoReplayUrl(replay().code)}
						target="_blank"
						rel="noopener noreferrer"
						class={styles.scoreboardReplay}
					>
						<span class={styles.scoreboardReplayCode}>{replay().code}</span>
						{replay().playerName ? (
							<span class={styles.scoreboardReplayPlayer}>
								{replay().playerName}
							</span>
						) : null}
						<ExternalLink size={14} />
					</a>
				)}
			</For>
		</div>
	);
}

function ScoreboardBuildPopover(props: { abilities: string[][] }) {
	const { t } = useTranslation(["common"]);

	return (
		<SendouPopover
			trigger={
				<SendouButton shape="circle" size="small" variant="minimal">
					<Image
						path={navIconUrl("builds")}
						alt={t("common:pages.builds")}
						size={18}
					/>
				</SendouButton>
			}
		>
			<div class={styles.scoreboardAbilities}>
				<For each={props.abilities} keyed={false}>
					{(row) => (
						<div class={styles.scoreboardAbilityRow}>
							<For each={row()} keyed={false}>
								{(ability, j) => (
									<Ability
										ability={toAbility(ability())}
										size={j === 0 ? "MAIN" : "SUB"}
									/>
								)}
							</For>
						</div>
					)}
				</For>
			</div>
		</SendouPopover>
	);
}

function toAbility(value: string): AbilityWithUnknown {
	return ABILITY_NAMES.has(value) ? (value as AbilityWithUnknown) : "UNKNOWN";
}

function TimelineEventRow(props: {
	icon: JSX.Element;
	alphaContent: JSX.Element;
	bravoContent: JSX.Element;
}) {
	return (
		<div class={styles.eventRow}>
			<div class={styles.eventAlpha}>{props.alphaContent}</div>
			<div class={styles.subCenter}>{props.icon}</div>
			<div>{props.bravoContent}</div>
		</div>
	);
}

function ExplainerIcon(props: { icon: JSX.Element; description: string }) {
	return (
		<SendouPopover
			trigger={
				<SendouButton
					variant="minimal"
					class={styles.explainerTrigger}
					aria-label={props.description}
				>
					{props.icon}
				</SendouButton>
			}
		>
			{props.description}
		</SendouPopover>
	);
}

function TimelinePickBanRow(props: { event: TimelinePickBanEvent }) {
	const { t } = useTranslation(["q"]);
	const isPick = () => props.event.kind === "PICK";

	return (
		<TimelineEventRow
			icon={
				<ExplainerIcon
					icon={
						isPick() ? (
							<MousePointerClick
								size={32}
								class={`${styles.eventIcon} ${styles.pickIcon}`}
							/>
						) : (
							<X size={32} class={`${styles.eventIcon} ${styles.banIcon}`} />
						)
					}
					description={
						isPick()
							? t("q:match.timeline.explainer.pick")
							: t("q:match.timeline.explainer.ban")
					}
				/>
			}
			alphaContent={
				props.event.alphaEntries.length > 0 ? (
					<PickBanGroup entries={props.event.alphaEntries} side="ALPHA" />
				) : null
			}
			bravoContent={
				props.event.bravoEntries.length > 0 ? (
					<PickBanGroup entries={props.event.bravoEntries} side="BRAVO" />
				) : null
			}
		/>
	);
}

function PickBanGroup(props: {
	entries: Array<{ stageId?: StageId; mode?: ModeShort }>;
	side: MatchSide;
}) {
	return (
		<div
			class={[
				styles.pickBanGroup,
				{ [styles.pickBanGroupBravo]: props.side === "BRAVO" },
			]}
		>
			<For each={props.entries} keyed={false}>
				{(entry) => <PickBanEntry entry={entry()} />}
			</For>
		</div>
	);
}

function PickBanEntry(props: {
	entry: { stageId?: StageId; mode?: ModeShort };
}) {
	return (
		<Switch>
			<Match when={props.entry.stageId !== undefined}>
				<StageImage
					stageId={props.entry.stageId!}
					width={56}
					class={styles.pickBanStageImage}
				/>
			</Match>
			<Match when={props.entry.mode}>
				{(mode) => (
					<div class={styles.pickBanModeTile}>
						<ModeImage mode={mode()} size={24} />
					</div>
				)}
			</Match>
		</Switch>
	);
}

function TimelineSubstitutionRow(props: {
	substitution: InferredSubstitution;
}) {
	const { t } = useTranslation(["q"]);
	return (
		<TimelineEventRow
			icon={
				<ExplainerIcon
					icon={<RefreshCcw size={32} class={styles.eventIcon} />}
					description={t("q:match.timeline.explainer.substitution")}
				/>
			}
			alphaContent={
				props.substitution.side === "ALPHA" ? (
					<SubstitutionDetail substitution={props.substitution} />
				) : null
			}
			bravoContent={
				props.substitution.side === "BRAVO" ? (
					<SubstitutionDetail substitution={props.substitution} />
				) : null
			}
		/>
	);
}

function SubstitutionDetail(props: { substitution: InferredSubstitution }) {
	const { t } = useTranslation(["q"]);

	return (
		<div class={styles.subDetail}>
			<span class={styles.subLabelOut}>{t("q:match.timeline.out")}</span>
			<div class="stack horizontal items-center sm">
				<Avatar user={props.substitution.playerOut} size="xxxs" />
				<span class={styles.subPlayerName}>
					{props.substitution.playerOut.username}
				</span>
			</div>
			<span class={styles.subLabelIn}>{t("q:match.timeline.in")}</span>
			<div class="stack horizontal items-center sm">
				<Avatar user={props.substitution.playerIn} size="xxxs" />
				<span class={styles.subPlayerName}>
					{props.substitution.playerIn.username}
				</span>
			</div>
		</div>
	);
}

function TimelineSpSection(props: { spChanges: TimelineSpChanges }) {
	const { t } = useTranslation(["q"]);
	const alphaMembersWithDiff = () =>
		props.spChanges.alpha.members.filter(
			(m) => !m.skillDifference.calculated || m.skillDifference.spDiff !== 0,
		);
	const bravoMembersWithDiff = () =>
		props.spChanges.bravo.members.filter(
			(m) => !m.skillDifference.calculated || m.skillDifference.spDiff !== 0,
		);

	const hasContent = () =>
		Math.max(alphaMembersWithDiff().length, bravoMembersWithDiff().length) >
			0 ||
		Boolean(props.spChanges.alpha.skillDifference) ||
		Boolean(props.spChanges.bravo.skillDifference);

	return (
		<Show when={hasContent()}>
			<div class={styles.spSection}>
				<div class={styles.spColumn}>
					<For each={alphaMembersWithDiff()} keyed={(m) => m.user.id}>
						{(m) => <SpMemberDetail member={m()} />}
					</For>
					<Show when={props.spChanges.alpha.skillDifference}>
						{(skillDifference) => (
							<SpTeamDetail skillDifference={skillDifference()} />
						)}
					</Show>
				</div>
				<div class={styles.spIcon}>
					<ExplainerIcon
						icon={<TrendingUp size={32} class={styles.eventIcon} />}
						description={t("q:match.timeline.explainer.spChange")}
					/>
				</div>
				<div class={styles.spColumn}>
					<For each={bravoMembersWithDiff()} keyed={(m) => m.user.id}>
						{(m) => <SpMemberDetail member={m()} />}
					</For>
					<Show when={props.spChanges.bravo.skillDifference}>
						{(skillDifference) => (
							<SpTeamDetail skillDifference={skillDifference()} />
						)}
					</Show>
				</div>
			</div>
		</Show>
	);
}

function SpMemberDetail(props: { member: TimelineSpMember }) {
	const calculated = () =>
		props.member.skillDifference.calculated
			? props.member.skillDifference
			: undefined;
	const calculating = () =>
		!props.member.skillDifference.calculated
			? props.member.skillDifference
			: undefined;

	return (
		<Switch>
			<Match when={calculated()}>
				{(skillDifference) => (
					<div class={styles.spDetail}>
						<Avatar user={props.member.user} size="xxs" />
						<SpDeltaTrigger
							diff={skillDifference().spDiff}
							oldSp={skillDifference().oldSp}
							newSp={skillDifference().newSp}
						/>
					</div>
				)}
			</Match>
			<Match when={calculating()}>
				{(skillDifference) => (
					<div class={styles.spDetail}>
						<Avatar user={props.member.user} size="xxs" />
						<div class={styles.spDetailContent}>
							<Gauge size={18} />
							{skillDifference().matchesCount ===
							skillDifference().matchesCountNeeded ? (
								<span>
									{skillDifference().newSp ? (
										<>{skillDifference().newSp}SP</>
									) : null}
								</span>
							) : (
								<span>
									{skillDifference().matchesCount}/
									{skillDifference().matchesCountNeeded}
								</span>
							)}
						</div>
					</div>
				)}
			</Match>
		</Switch>
	);
}

function SpTeamDetail(props: { skillDifference: GroupSkillDifference }) {
	const calculated = () =>
		props.skillDifference.calculated ? props.skillDifference : undefined;
	const calculating = () =>
		!props.skillDifference.calculated ? props.skillDifference : undefined;

	return (
		<div class={styles.spDetail}>
			<div class={styles.spTeamIcon}>
				<Users size={16} />
			</div>
			<Switch>
				<Match when={calculated()}>
					{(skillDifference) => (
						<SpDeltaTrigger
							diff={skillDifference().newSp - skillDifference().oldSp}
							oldSp={skillDifference().oldSp}
							newSp={skillDifference().newSp}
						/>
					)}
				</Match>
				<Match when={calculating()}>
					{(skillDifference) => (
						<div class={styles.spDetailContent}>
							<Gauge size={18} />
							{skillDifference().newSp ? (
								<span>{skillDifference().newSp}SP</span>
							) : (
								<span>
									{skillDifference().matchesCount}/
									{skillDifference().matchesCountNeeded}
								</span>
							)}
						</div>
					)}
				</Match>
			</Switch>
		</div>
	);
}

function SpDeltaTrigger(props: {
	diff: number;
	oldSp?: number;
	newSp?: number;
}) {
	return (
		<Show
			when={
				props.oldSp !== undefined && props.newSp !== undefined
					? { oldSp: props.oldSp, newSp: props.newSp }
					: undefined
			}
			fallback={
				<div class={styles.spDetailContent}>
					<SpDelta diff={props.diff} />
				</div>
			}
		>
			{(sp) => (
				<SendouPopover
					trigger={
						<SendouButton variant="minimal" class={styles.spDeltaTrigger}>
							<SpDelta diff={props.diff} />
						</SendouButton>
					}
				>
					<div class={styles.spRawPopover}>
						<span>{sp().oldSp}SP</span>
						<ArrowRight size={16} />
						<span>{sp().newSp}SP</span>
					</div>
				</SendouPopover>
			)}
		</Show>
	);
}
