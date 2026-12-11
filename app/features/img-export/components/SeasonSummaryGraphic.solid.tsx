// twin-of: SeasonSummaryGraphic.tsx@9dc403dc2c43
import type { JSX } from "@solidjs/web";
import { For, useContext } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Flag } from "~/components/Flag";
import { TierImage, WeaponImage } from "~/components/Image";
import { StageBannerBox } from "~/components/StageBannerBox";
import { TierPill } from "~/components/TierPill";
import {
	type SeasonActivity,
	SeasonActivityCalendar,
} from "~/features/mmr/components/SeasonActivityCalendar";
import { SeasonSpChart } from "~/features/mmr/components/SeasonSpChart";
import type { TierName } from "~/features/mmr/mmr-constants";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MainWeaponId, StageId } from "~/modules/in-game-lists/types";
import {
	GraphicBoxLabel,
	GraphicContainer,
	GraphicDateRangeSubtitle,
	GraphicFooter,
	GraphicHeader,
	GraphicPlacementCell,
	type GraphicPlayer,
	GraphicPlayerChip,
	GraphicQrCodeContext,
	GraphicScore,
	GraphicSectionDivider,
	GraphicSiteUrl,
	GraphicStat,
	GraphicStatsRow,
	GraphicTitle,
	GraphicWonLost,
} from "./Graphic";
import styles from "./SeasonSummaryGraphic.module.css";

const CHART_POINTS_NEEDED = 2;
const TOP_MATES_COUNT = 3;
/** Without weapons the teammates box is alone next to the calendar, so it has room for more */
const TOP_MATES_COUNT_WITHOUT_WEAPONS = 6;

export interface SeasonSummaryGraphicBestSet {
	opponentPlayers: GraphicPlayer[];
	ownScore: number;
	opponentScore: number;
	/** Average SP of the opponents when the set was played */
	opponentSp: number;
	/** Where the set was played e.g. "SendouQ" or a tournament name */
	context: string;
}

export interface SeasonSummaryGraphicStats {
	tier: { name: TierName; isPlus: boolean };
	sp: number;
	setsWon: number;
	setsLost: number;
	mapsWon: number;
	mapsLost: number;
	longestWinStreak: number;
	/** Sets that went to a deciding map */
	clutch?: { won: number; total: number };
	soloRank?: number;
	teamRank?: {
		/** Omitted when the roster is not on the main team leaderboard */
		rank?: number;
		sp: number;
		mates: GraphicPlayer[];
		team?: {
			name: string;
			logoUrl?: string;
		};
	};
	topMates: Array<{
		player: GraphicPlayer;
		userId: number;
		avatarUrl?: string;
		setsCount: number;
	}>;
	bestStage?: { stageId: StageId; winratePercentage: number };
	/** Highest SP reached during the season */
	peakSp: number;
	/** SP at the end of each day played, dates in "yyyy-MM-dd" format */
	spProgression: Array<{ date: string; sp: number }>;
	/** Days with at least one set played, dates in "yyyy-MM-dd" format */
	activeDays: Array<{ date: string; activity: SeasonActivity }>;
	bestSets: SeasonSummaryGraphicBestSet[];
	bestTournament?: {
		name: string;
		logoUrl?: string;
		tier?: number;
		placement: number;
		teamsCount: number;
	};
	topWeapons: Array<{ weaponSplId: MainWeaponId; usagePercentage: number }>;
}

export function SeasonSummaryGraphic(props: {
	user: {
		id: number;
		name: string;
		customUrl?: string;
		countryCode?: string;
		avatarUrl?: string;
	};
	season: number;
	seasonDateRange: { starts: Date; ends: Date };
	stats: SeasonSummaryGraphicStats;
}) {
	const { t } = useTranslation(["user", "calendar", "game-misc"]);
	const qrCodeUrl = useContext(GraphicQrCodeContext);

	const stats = () => props.stats;
	const shownMates = () =>
		stats().topMates.slice(
			0,
			stats().topWeapons.length > 0
				? TOP_MATES_COUNT
				: TOP_MATES_COUNT_WITHOUT_WEAPONS,
		);

	return (
		<GraphicContainer>
			<GraphicHeader
				avatarUrl={props.user.avatarUrl}
				identiconInput={String(props.user.id)}
				titleRow={
					<>
						{props.user.countryCode ? (
							<Flag countryCode={props.user.countryCode} tiny />
						) : null}
						<GraphicTitle>{props.user.name}</GraphicTitle>
					</>
				}
				subtitle={
					<GraphicDateRangeSubtitle
						from={props.seasonDateRange.starts}
						to={props.seasonDateRange.ends}
					/>
				}
				trailing={
					<div class={styles.seasonBadge}>
						{t("user:seasons.season")} {props.season}
					</div>
				}
			/>
			<SummaryBox class={styles.hero}>
				<TierImage tier={stats().tier} width={92} />
				<div>
					<div class={styles.heroTierName}>
						{stats().tier.name}
						{stats().tier.isPlus ? "+" : ""}
					</div>
					<div class={styles.heroSp}>{stats().sp.toFixed(1)}SP</div>
					{stats().peakSp.toFixed(1) === stats().sp.toFixed(1) ? null : (
						<div class={styles.heroPeak}>
							{t("user:seasons.peak")} {stats().peakSp.toFixed(1)}SP
						</div>
					)}
				</div>
				{typeof stats().soloRank === "number" ? (
					<div class={styles.rankBlock}>
						<div class={styles.rankValue}>#{stats().soloRank}</div>
						<GraphicBoxLabel>
							{t("user:seasons.summary.soloRank")}
						</GraphicBoxLabel>
					</div>
				) : null}
			</SummaryBox>
			{stats().teamRank ? <TeamRankRow teamRank={stats().teamRank!} /> : null}
			<GraphicStatsRow>
				<GraphicStat label={t("user:seasons.summary.sets")}>
					<GraphicWonLost won={stats().setsWon} lost={stats().setsLost} />
				</GraphicStat>
				<GraphicStat label={t("user:seasons.summary.maps")}>
					<GraphicWonLost won={stats().mapsWon} lost={stats().mapsLost} />
				</GraphicStat>
				{stats().clutch && stats().clutch!.total > 0 ? (
					<GraphicStat label={t("user:seasons.summary.clutch")}>
						<GraphicWonLost
							won={stats().clutch!.won}
							lost={stats().clutch!.total - stats().clutch!.won}
						/>
					</GraphicStat>
				) : null}
				<GraphicStat label={t("user:seasons.summary.winStreak")}>
					{stats().longestWinStreak}
				</GraphicStat>
			</GraphicStatsRow>
			{stats().spProgression.length >= CHART_POINTS_NEEDED ? (
				<SummaryBox>
					<SeasonSpChart points={stats().spProgression} />
				</SummaryBox>
			) : null}
			{stats().bestStage ? (
				<StageBannerBox
					stageId={stats().bestStage!.stageId}
					class={`${styles.box} ${styles.bestStageRow}`}
				>
					<GraphicBoxLabel>
						{t("user:seasons.summary.bestStage")}
					</GraphicBoxLabel>
					<div class={styles.bestStageName}>
						{t(`game-misc:STAGE_${stats().bestStage!.stageId}`)}{" "}
						<span class={styles.bestStageWinrate}>
							{Math.round(stats().bestStage!.winratePercentage)}%
						</span>
					</div>
				</StageBannerBox>
			) : null}
			<div class={styles.middleGrid}>
				<SummaryBox>
					<GraphicBoxLabel>
						{t("user:seasons.summary.activity")}
					</GraphicBoxLabel>
					<SeasonActivityCalendar
						seasonDateRange={props.seasonDateRange}
						activeDays={stats().activeDays}
						class={styles.activityCalendar}
					/>
				</SummaryBox>
				<div class={styles.sideStack}>
					{stats().topWeapons.length > 0 ? (
						<SummaryBox>
							<GraphicBoxLabel>
								{t("user:seasons.summary.topWeapons")}
							</GraphicBoxLabel>
							<div class={styles.weaponsRow}>
								<For
									each={stats().topWeapons}
									keyed={(weapon) => weapon.weaponSplId}
								>
									{(weapon) => (
										<div class={styles.weaponUsage}>
											<WeaponImage
												weaponSplId={weapon().weaponSplId}
												variant="badge"
												size={52}
											/>
											<GraphicBoxLabel>
												{Math.round(weapon().usagePercentage)}%
											</GraphicBoxLabel>
										</div>
									)}
								</For>
							</div>
						</SummaryBox>
					) : null}
					{shownMates().length > 0 ? (
						<SummaryBox
							class={
								stats().topWeapons.length === 0
									? styles.matesBoxExpanded
									: undefined
							}
						>
							<GraphicBoxLabel>
								{t("user:seasons.summary.topMates")}
							</GraphicBoxLabel>
							<div class={styles.matesList}>
								<For each={shownMates()} keyed={(mate) => mate.player.name}>
									{(mate) => (
										<div class={styles.mateRow}>
											<Avatar
												url={mate().avatarUrl}
												identiconInput={String(mate().userId)}
												size="xxs"
												alt=""
											/>
											<div class={styles.mateName}>
												{mate().player.countryCode ? (
													<Flag countryCode={mate().player.countryCode!} tiny />
												) : null}
												<span class={[styles.mateNameText, "truncate"]}>
													{mate().player.name}
												</span>
											</div>
											<GraphicBoxLabel class={styles.mateSets}>
												{t("user:seasons.summary.count.sets", {
													count: mate().setsCount,
												})}
											</GraphicBoxLabel>
										</div>
									)}
								</For>
							</div>
						</SummaryBox>
					) : null}
				</div>
			</div>
			{stats().bestSets.length > 0 ? (
				<>
					<GraphicSectionDivider>
						{t("user:seasons.summary.bestWins")}
					</GraphicSectionDivider>
					<ol class={styles.bestSetsList}>
						<For each={stats().bestSets}>
							{(set) => (
								<li class={[styles.box, styles.bestSetRow]}>
									<GraphicScore
										ownScore={set.ownScore}
										opponentScore={set.opponentScore}
									/>
									<div class={styles.setInfo}>
										<GraphicBoxLabel class="truncate">
											{set.context}
										</GraphicBoxLabel>
										<div
											class={[styles.playersInline, styles.playersInlineStart]}
										>
											<For
												each={set.opponentPlayers}
												keyed={(player) => player.name}
											>
												{(player) => <GraphicPlayerChip player={player()} />}
											</For>
										</div>
									</div>
									<div class={styles.setSp}>
										<div class={styles.setSpValue}>
											{set.opponentSp.toFixed(1)}
										</div>
										<GraphicBoxLabel>
											{t("user:seasons.summary.opponentSp")}
										</GraphicBoxLabel>
									</div>
								</li>
							)}
						</For>
					</ol>
				</>
			) : null}
			{stats().bestTournament ? (
				<BestTournament bestTournament={stats().bestTournament!} />
			) : null}
			{qrCodeUrl() ? null : (
				<GraphicFooter>
					<div>
						{t("user:seasons.summary.count.sets", {
							count: stats().setsWon + stats().setsLost,
						})}{" "}
						·{" "}
						{t("user:seasons.summary.count.maps", {
							count: stats().mapsWon + stats().mapsLost,
						})}
					</div>
					<GraphicSiteUrl
						path={userSeasonsPage({ user: props.user, season: props.season })}
					/>
				</GraphicFooter>
			)}
		</GraphicContainer>
	);
}

function TeamRankRow(props: {
	teamRank: NonNullable<SeasonSummaryGraphicStats["teamRank"]>;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<SummaryBox class={styles.teamRankRow}>
			{props.teamRank.team ? (
				<Avatar
					url={props.teamRank.team.logoUrl}
					identiconInput={props.teamRank.team.name}
					size="sm"
					alt=""
				/>
			) : null}
			<div class={styles.teamRankInfo}>
				<div class={styles.teamRankTitle}>
					{props.teamRank.team ? (
						<span class={[styles.teamRankName, "truncate"]}>
							{props.teamRank.team.name}
						</span>
					) : null}
					<div
						class={[
							styles.teamRankSp,
							{
								[styles.teamRankSpSecondary]: Boolean(props.teamRank.team),
							},
						]}
					>
						{props.teamRank.sp.toFixed(1)}SP
					</div>
				</div>
				<div class={[styles.playersInline, styles.playersInlineStart]}>
					<For each={props.teamRank.mates} keyed={(mate) => mate.name}>
						{(mate) => <GraphicPlayerChip player={mate()} />}
					</For>
				</div>
			</div>
			{typeof props.teamRank.rank === "number" ? (
				<div class={styles.rankBlock}>
					<div class={styles.rankValue}>#{props.teamRank.rank}</div>
					<GraphicBoxLabel>
						{t("user:seasons.summary.teamRank")}
					</GraphicBoxLabel>
				</div>
			) : null}
		</SummaryBox>
	);
}

function BestTournament(props: {
	bestTournament: NonNullable<SeasonSummaryGraphicStats["bestTournament"]>;
}) {
	const { t } = useTranslation(["user", "calendar"]);

	return (
		<>
			<GraphicSectionDivider>
				{t("user:seasons.summary.bestTournament")}
			</GraphicSectionDivider>
			<SummaryBox class={styles.tournamentRow}>
				<GraphicPlacementCell placement={props.bestTournament.placement} />
				<Avatar
					url={props.bestTournament.logoUrl}
					identiconInput={props.bestTournament.name}
					size="sm"
					alt=""
				/>
				<div class={styles.tournamentInfo}>
					<div class={[styles.tournamentName, "truncate"]}>
						{props.bestTournament.name}
					</div>
					<div class={styles.tournamentMeta}>
						{t("calendar:count.teams", {
							count: props.bestTournament.teamsCount,
						})}
					</div>
				</div>
				{typeof props.bestTournament.tier === "number" ? (
					<TierPill tier={props.bestTournament.tier} withoutAnimation />
				) : null}
			</SummaryBox>
		</>
	);
}

function SummaryBox(props: { class?: string; children: JSX.Element }) {
	return <div class={[styles.box, props.class]}>{props.children}</div>;
}
