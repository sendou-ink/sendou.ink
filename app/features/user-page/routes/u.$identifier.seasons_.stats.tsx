import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import {
	children,
	createMemo,
	createSignal,
	Errored,
	For,
	Loading,
	Show,
} from "solid-js";
import { CircleBackdrop } from "~/components/CircleBackdrop";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton, SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSection } from "~/components/elements/Section";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { ModeImage, StageImage, WeaponImage } from "~/components/Image";
import {
	ArrowLeft,
	ChartLine,
	Crosshair,
	Handshake,
	MapIcon,
	Swords,
} from "~/components/icons/lucide";
import { Placement } from "~/components/Placement";
import { SeasonSelect } from "~/features/mmr/components/SeasonSelect";
import { SeasonSpChart } from "~/features/mmr/components/SeasonSpChart";
import { ordinalToSp } from "~/features/mmr/mmr-utils";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { modesShort } from "~/modules/in-game-lists/modes";
import { stageIds } from "~/modules/in-game-lists/stage-ids";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import { cutToNDecimalPlaces, winPercentage } from "~/utils/number";
import type { SendouRouteHandle } from "~/utils/remix.server";
import type { UserSeasonStatsData } from "../api/user-season-queries";
import * as queries from "../api/user-season-queries";
import { SeasonPlayersTable } from "../components/SeasonPlayersTable";
import { SubPageHeader } from "../components/SubPageHeader";
import { SEASON_STATS_TABS, type SeasonStatsTab } from "../user-page-constants";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userSeasonsStatsSearchParams } from "../user-page-search-params";
import styles from "./u.$identifier.seasons_.stats.module.css";

export const route = defineFileRoute("/u/:identifier/seasons/stats", {
	preload: ({ params, location }) => {
		void queries.userSeasonStats(
			params.identifier,
			userSeasonsStatsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["user", "weapons", "game-misc"],
};

const TAB_LABEL_KEYS = {
	overview: "overview",
	stages: "stages",
	weapons: "weapons",
	mates: "teammates",
	enemies: "opponents",
} as const satisfies Record<SeasonStatsTab, string>;

type OverviewData = NonNullable<UserSeasonStatsData["overview"]>;

const DAYS_WITH_SKILL_NEEDED_TO_SHOW_POWER_CHART = 2;
const OVERVIEW_WEAPONS_COUNT = 4;
const OVERVIEW_STAGES_COUNT = 8;
const HEATMAP_FEW_MAPS_THRESHOLD = 5;

export default function UserSeasonsStatsPage(
	props: RouteProps<"/u/:identifier/seasons/stats">,
) {
	const { t } = useTranslation(["user"]);
	const searchParams = useLocationSearchParams(userSeasonsStatsSearchParams);
	// null for a user without seasons
	const loadedData = createMemo(() =>
		queries.userSeasonStats(props.params.identifier, searchParams()),
	);
	const layoutData = useUserPageLayoutData();
	const [, setSeason] = useSearchParam(userSeasonsStatsSearchParams, "season");

	return (
		<Show
			when={loadedData()}
			fallback={
				<div>
					<SubPageHeader user={layoutData().user} title={t("user:seasons")} />
					<EmptyState navItem="sendouq">
						{t("user:seasons.noSeasons")}
					</EmptyState>
				</div>
			}
		>
			{(data) => (
				<div class={[styles.container, "stack lg"]}>
					<SubPageHeader
						user={layoutData().user}
						title={t("user:seasons.stats.title", { season: data().season })}
						subtitle={
							<LinkButton
								to={userSeasonsPage({
									user: layoutData().user,
									season: data().season,
								})}
								variant="minimal"
								size="small"
								icon={<ArrowLeft />}
								class={styles.historyLink}
							>
								{t("user:seasons.history")}
							</LinkButton>
						}
					>
						<div class={styles.seasonSelect}>
							<SeasonSelect
								label={t("user:seasons.season")}
								season={data().season}
								onChange={setSeason}
								isSeasonDisabled={(seasonNth) =>
									!data().seasonsParticipatedIn.includes(seasonNth)
								}
							/>
						</div>
					</SubPageHeader>
					{data().seasonsParticipatedIn.includes(data().season) ? (
						<SeasonStatsTabs data={data()} />
					) : (
						<EmptyState navItem="sendouq">{t("user:seasons.noQ")}</EmptyState>
					)}
				</div>
			)}
		</Show>
	);
}

function SeasonStatsTabs(props: { data: UserSeasonStatsData }) {
	const { t } = useTranslation(["user"]);
	const [, setTab] = useSearchParam(userSeasonsStatsSearchParams, "tab");

	return (
		<SendouTabs
			selectedKey={props.data.tab}
			onSelectionChange={(key) => setTab(key as SeasonStatsTab)}
		>
			<SendouTabList>
				{SEASON_STATS_TABS.map((tabKey) => (
					<SendouTab id={tabKey}>
						{t(`user:seasons.tabs.${TAB_LABEL_KEYS[tabKey]}`)}
					</SendouTab>
				))}
			</SendouTabList>
			<SendouTabPanel id="overview">
				{props.data.overview ? (
					<Overview
						data={props.data}
						overview={props.data.overview}
						onShowAll={setTab}
					/>
				) : null}
			</SendouTabPanel>
			<SendouTabPanel id="stages">
				{props.data.stages ? (
					<SendouSection>
						<StageModeHeatmap data={props.data} stages={props.data.stages} />
					</SendouSection>
				) : null}
			</SendouTabPanel>
			<SendouTabPanel id="weapons">
				{props.data.weapons ? (
					<SendouSection>
						<MostPlayedWeapons weapons={props.data.weapons} showCounts />
					</SendouSection>
				) : null}
			</SendouTabPanel>
			{(["mates", "enemies"] as const).map((playersTab) => (
				<SendouTabPanel id={playersTab}>
					{props.data.players ? (
						<SendouSection>
							<SeasonPlayersTable
								players={props.data.players.list}
								activityWeeks={props.data.players.activityWeeks}
								season={props.data.season}
								variant="full"
							/>
						</SendouSection>
					) : null}
				</SendouTabPanel>
			))}
		</SendouTabs>
	);
}

function Overview(props: {
	data: UserSeasonStatsData;
	overview: OverviewData;
	onShowAll: (tab: SeasonStatsTab) => void;
}) {
	const { t } = useTranslation(["user", "common"]);

	const showAllButton = (tab: SeasonStatsTab) => (
		<SendouButton
			variant="minimal"
			size="small"
			onClick={() => props.onShowAll(tab)}
		>
			{t("common:actions.showAll")}
		</SendouButton>
	);

	return (
		<div class="stack lg">
			<KeyStats overview={props.overview} />
			<div class={styles.chartAndWeapons}>
				<SendouSection title={t("user:seasons.stats.spChart")} icon={ChartLine}>
					{props.overview.skills.length >=
					DAYS_WITH_SKILL_NEEDED_TO_SHOW_POWER_CHART ? (
						<PowerChart skills={props.overview.skills} />
					) : (
						<NotEnoughData />
					)}
				</SendouSection>
				<SendouSection
					title={t("user:seasons.stats.mostPlayedWeapons")}
					icon={Crosshair}
					action={
						props.overview.weapons.length > 0 ? showAllButton("weapons") : null
					}
				>
					<MostPlayedWeapons
						weapons={props.overview.weapons}
						limit={OVERVIEW_WEAPONS_COUNT}
					/>
				</SendouSection>
			</div>
			<SendouSection
				title={t("user:seasons.stats.stageModeWinRates")}
				icon={MapIcon}
				action={showAllButton("stages")}
			>
				<StageModeHeatmap
					data={props.data}
					stages={props.overview.stages}
					limit={OVERVIEW_STAGES_COUNT}
				/>
			</SendouSection>
			<div class={styles.playerCards}>
				<SendouSection
					title={t("user:seasons.stats.frequentTeammates")}
					icon={Handshake}
					action={showAllButton("mates")}
				>
					<SeasonPlayersTable
						players={props.overview.mates}
						season={props.data.season}
						variant="compact"
					/>
				</SendouSection>
				<SendouSection
					title={t("user:seasons.stats.frequentOpponents")}
					icon={Swords}
					action={showAllButton("enemies")}
				>
					<SeasonPlayersTable
						players={props.overview.enemies}
						season={props.data.season}
						variant="compact"
					/>
				</SendouSection>
			</div>
		</div>
	);
}

function NotEnoughData() {
	const { t } = useTranslation(["user"]);

	return (
		<div class="text-sm text-lighter text-center italic my-4">
			{t("user:seasons.stats.notEnoughData")}
		</div>
	);
}

function KeyStats(props: { overview: OverviewData }) {
	const { t } = useTranslation(["user"]);

	const sets = () => props.overview.winrates.sets;
	const maps = () => props.overview.winrates.maps;

	return (
		<div class={styles.keyStats}>
			<KeyStat
				label={t("user:seasons.stats.rank")}
				value={
					props.overview.skill
						? `${props.overview.skill.tier.name}${props.overview.skill.tier.isPlus ? "+" : ""}`
						: "–"
				}
				sub={
					props.overview.skill
						? `${ordinalToSp(props.overview.skill.ordinal).toFixed(2)}SP · #${props.overview.skill.leaderboardPlacement}`
						: null
				}
			/>
			<KeyStat
				label={t("user:seasons.summary.sets")}
				value={`${sets().wins}–${sets().losses}`}
				sub={
					<WinRateSub wins={sets().wins} losses={sets().losses} unit="sets" />
				}
			/>
			<KeyStat
				label={t("user:seasons.summary.maps")}
				value={`${maps().wins}–${maps().losses}`}
				sub={
					<WinRateSub wins={maps().wins} losses={maps().losses} unit="maps" />
				}
			/>
			<KeyStat
				label={t("user:seasons.tournaments")}
				value={String(props.overview.tournaments.count)}
				sub={
					props.overview.tournaments.bestPlacement ? (
						<>
							{t("user:seasons.bestFinish")}:{" "}
							<Placement
								placement={props.overview.tournaments.bestPlacement}
								textOnly
								showAsSuperscript={false}
							/>
						</>
					) : null
				}
			/>
		</div>
	);
}

function KeyStat(props: { label: string; value: string; sub: JSX.Element }) {
	const sub = children(() => props.sub);

	return (
		<SendouSection title={props.label}>
			<div class={styles.keyStat}>
				<div class={styles.keyStatValue}>{props.value}</div>
				{/* an empty string still renders the container */}
				{sub() !== null && sub() !== undefined ? (
					<div class="text-sm text-lighter">{sub()}</div>
				) : null}
			</div>
		</SendouSection>
	);
}

function WinRateSub(props: {
	wins: number;
	losses: number;
	unit: "sets" | "maps";
}) {
	const { t } = useTranslation(["user"]);

	const winRate = () => winPercentage(props.wins, props.losses);

	return (
		<>
			{typeof winRate() === "number" ? (
				<>
					{t("user:seasons.stats.winRate", {
						percent: Math.round(winRate()!),
					})}{" "}
					·{" "}
					{t(`user:seasons.summary.count.${props.unit}`, {
						count: props.wins + props.losses,
					})}
				</>
			) : (
				""
			)}
		</>
	);
}

function PowerChart(props: { skills: OverviewData["skills"] }) {
	return (
		<SeasonSpChart
			points={props.skills.map((skill) => ({
				date: skill.date,
				sp: ordinalToSp(skill.ordinal),
			}))}
			class={styles.powerChart}
			interactive
		/>
	);
}

function MostPlayedWeapons(props: {
	weapons: OverviewData["weapons"];
	limit?: number;
	showCounts?: boolean;
}) {
	const { t } = useTranslation(["user", "weapons"]);

	const totalCount = () =>
		props.weapons.reduce((acc, cur) => cur.count + acc, 0);

	return (
		<Show
			when={props.weapons.length > 0}
			fallback={
				<div class="text-sm text-lighter text-center italic my-4">
					{t("user:seasons.noReportedWeapons")}
				</div>
			}
		>
			<div class="stack md">
				<div
					class={[
						styles.weaponShares,
						{ [styles.weaponSharesGrid]: !props.limit },
					]}
				>
					<For
						each={props.weapons.slice(0, props.limit)}
						keyed={(weapon) => weapon.weaponSplId}
					>
						{(weapon) => {
							const share = () =>
								Math.round((weapon().count / totalCount()) * 100);

							return (
								<div class={styles.weaponShare}>
									<CircleBackdrop>
										<WeaponImage
											weaponSplId={weapon().weaponSplId}
											variant="badge"
											size={36}
										/>
									</CircleBackdrop>
									<div class="stack xxs">
										<div class="stack horizontal sm justify-between text-sm">
											<span>{t(`weapons:MAIN_${weapon().weaponSplId}`)}</span>
											<span class="text-lighter whitespace-nowrap">
												{props.showCounts
													? `${t("user:seasons.summary.count.maps", { count: weapon().count })} · `
													: null}
												{share()}%
											</span>
										</div>
										<div class={styles.bar}>
											<div style={{ width: `${share()}%` }} />
										</div>
									</div>
								</div>
							);
						}}
					</For>
				</div>
				<div class="text-xs text-lighter">
					{t("user:seasons.stats.weaponsShare")}
				</div>
			</div>
		</Show>
	);
}

function StageModeHeatmap(props: {
	data: UserSeasonStatsData;
	stages: OverviewData["stages"];
	limit?: number;
}) {
	const { t } = useTranslation(["user", "game-misc", "common"]);
	const layoutData = useUserPageLayoutData();

	const mapsPlayed = (stageId: StageId) =>
		Object.values(props.stages[stageId] ?? {}).reduce(
			(acc, cur) => acc + cur.wins + cur.losses,
			0,
		);

	const playedStageIds = () =>
		stageIds
			.filter((stageId) => mapsPlayed(stageId) > 0)
			.sort((a, b) => mapsPlayed(b) - mapsPlayed(a))
			.slice(0, props.limit);

	return (
		<Show when={playedStageIds().length > 0} fallback={<NotEnoughData />}>
			<div class="stack md">
				<div class={styles.heatmap}>
					<div />
					{modesShort.map((mode) => (
						<div class={styles.heatmapModeHeader}>
							<ModeImage mode={mode} size={20} />
							<span>{t(`common:modes.short.${mode}`)}</span>
						</div>
					))}
					<For each={playedStageIds()}>
						{(stageId) => (
							<>
								<div class={styles.heatmapStage}>
									<StageImage
										stageId={stageId}
										width={48}
										class="rounded"
										containerClassName={styles.heatmapStageImage}
									/>
									<span>{t(`game-misc:STAGE_${stageId}`)}</span>
								</div>
								{modesShort.map((mode) => (
									<HeatmapCell
										stageId={stageId}
										mode={mode}
										stats={props.stages[stageId]?.[mode]}
										season={props.data.season}
										userId={layoutData().user.id}
									/>
								))}
							</>
						)}
					</For>
				</div>
				<div class="stack horizontal md justify-between flex-wrap text-xs text-lighter">
					<span>{t("user:seasons.stats.clickACell")}</span>
					<span class="stack horizontal sm items-center">
						{t("user:seasons.stats.lower")}
						{(["low", "even", "high"] as const).map((bucket) => (
							<span class={styles.heatmapLegendSwatch} data-bucket={bucket} />
						))}
						{t("user:seasons.stats.higher")}
						<span class="ml-2">
							{t("user:seasons.stats.fewMaps", {
								count: HEATMAP_FEW_MAPS_THRESHOLD,
							})}
						</span>
					</span>
				</div>
			</div>
		</Show>
	);
}

function HeatmapCell(props: {
	stageId: StageId;
	mode: ModeShort;
	stats?: { wins: number; losses: number };
	season: number;
	userId: number;
}) {
	const { t } = useTranslation(["user", "game-misc", "common"]);

	const winRate = () =>
		props.stats ? winPercentage(props.stats.wins, props.stats.losses) : null;

	return (
		<Show
			when={props.stats && typeof winRate() === "number" ? props.stats : null}
			fallback={
				<div class={[styles.heatmapCell, styles.heatmapCellEmpty]}>–</div>
			}
		>
			{(stats) => (
				<SendouPopover
					trigger={
						<SendouButton
							variant="minimal"
							class={styles.heatmapCell}
							data-bucket={winRateBucket(winRate()!)}
							data-few={String(
								stats().wins + stats().losses < HEATMAP_FEW_MAPS_THRESHOLD,
							)}
							aria-label={`${t(`common:modes.short.${props.mode}`)} ${t(`game-misc:STAGE_${props.stageId}`)}`}
						>
							<span class="font-bold">{Math.round(winRate()!)}%</span>
							<span class="text-xxs">
								{stats().wins}–{stats().losses}
							</span>
						</SendouButton>
					}
				>
					<StageWeaponUsageStats
						modeShort={props.mode}
						season={props.season}
						stageId={props.stageId}
						userId={props.userId}
					/>
				</SendouPopover>
			)}
		</Show>
	);
}

function winRateBucket(winRate: number) {
	const marginFromEven = Math.round(winRate) - 50;

	if (marginFromEven >= 10) return "high";
	if (marginFromEven >= 3) return "good";
	if (marginFromEven <= -10) return "low";
	if (marginFromEven <= -3) return "bad";
	return "even";
}

type WeaponUsageTab = "SELF" | "MATE" | "ENEMY";

function StageWeaponUsageStats(props: {
	userId: number;
	season: number;
	modeShort: ModeShort;
	stageId: StageId;
}) {
	const { t } = useTranslation(["user", "game-misc"]);
	const [tab, setTab] = createSignal<WeaponUsageTab>("SELF");
	const weaponUsage = createMemo(() =>
		queries.weaponUsage({
			userId: props.userId,
			season: props.season,
			mode: props.modeShort,
			stageId: props.stageId,
		}),
	);

	const usages = () => weaponUsage().filter((u) => u.type === tab());

	const notice = (text: string) => (
		<div
			class={[
				styles.seasonWeaponUsageContainer,
				"items-center justify-center text-lighter p-2",
			]}
		>
			{text}
		</div>
	);

	return (
		<Errored fallback={notice(t("user:seasons.noReportedWeapons"))}>
			<Loading fallback={notice(t("user:seasons.loading"))}>
				<Show
					when={usages().length > 0}
					fallback={notice(t("user:seasons.noReportedWeapons"))}
				>
					<div class={styles.seasonWeaponUsageContainer}>
						<div class="stack horizontal sm text-xs items-center justify-center">
							<ModeImage mode={props.modeShort} width={18} />
							{t(`game-misc:STAGE_${props.stageId}`)}
						</div>
						<SendouTabs
							selectedKey={tab()}
							onSelectionChange={(id) => setTab(id as WeaponUsageTab)}
						>
							<SendouTabList>
								<SendouTab id="SELF">{t("user:seasons.tabs.self")}</SendouTab>
								<SendouTab id="MATE">
									{t("user:seasons.tabs.teammates")}
								</SendouTab>
								<SendouTab id="ENEMY">
									{t("user:seasons.tabs.opponents")}
								</SendouTab>
							</SendouTabList>
							{(["SELF", "MATE", "ENEMY"] as const).map((id) => (
								<SendouTabPanel id={id}>
									<div class={styles.seasonWeaponUsageWeaponsContainer}>
										<For each={usages()} keyed={(u) => u.weaponSplId}>
											{(u) => {
												const winrate = () =>
													cutToNDecimalPlaces(
														(u().wins / (u().wins + u().losses)) * 100,
													);

												return (
													<div>
														<CircleBackdrop>
															<WeaponImage
																weaponSplId={u().weaponSplId}
																variant="badge"
																size={54}
															/>
														</CircleBackdrop>
														<div
															class={[
																"text-xs font-bold",
																{
																	"text-success": winrate() >= 50,
																	"text-warning": winrate() < 50,
																},
															]}
														>
															{winrate()}%
														</div>
														<div class="text-xs">
															{u().wins} {t("user:seasons.win.short")}
														</div>
														<div class="text-xs">
															{u().losses} {t("user:seasons.loss.short")}
														</div>
													</div>
												);
											}}
										</For>
									</div>
								</SendouTabPanel>
							))}
						</SendouTabs>
					</div>
				</Show>
			</Loading>
		</Errored>
	);
}
