import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import type { JSX } from "@solidjs/web";
import { createMemo, For, Loading, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouPopover } from "~/components/elements/Popover";
import { SendouSection } from "~/components/elements/Section";
import {
	Image,
	ModeImage,
	StageImage,
	TierImage,
	WeaponImage,
} from "~/components/Image";
import {
	CalendarDays,
	ChartColumn,
	ChevronRight,
	HardDriveDownload,
	Users,
} from "~/components/icons/lucide";
import { LocaleTime } from "~/components/LocaleTime";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { useUser } from "~/features/auth/core/user";
import { ImageExportDialog } from "~/features/img-export/components/ImageExportDialog";
import { SeasonSummaryGraphic } from "~/features/img-export/components/SeasonSummaryGraphic";
import * as SeasonSummary from "~/features/img-export/core/SeasonSummary";
import { leaderboardsPage } from "~/features/leaderboards/leaderboards-urls";
import { SeasonActivityCalendar } from "~/features/mmr/components/SeasonActivityCalendar";
import * as Seasons from "~/features/mmr/core/Seasons";
import { CancelReportsSummary } from "~/features/sendouq-match/components/CancelReportsSummary";
import {
	userSeasonsPage,
	userSeasonsStatsPage,
} from "~/features/user-page/user-page-urls";
import { useFormatDistanceToNow } from "~/hooks/intl/useFormatDistanceToNow";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	useLocationSearchParams,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import {
	avatarUrl,
	sendouQMatchPage,
	smallImageUrl,
	tierImageUrl,
	userPage,
} from "~/utils/urls";
import type { UserPageLayoutData } from "../api/user-page-queries";
import type { UserSeasonsData } from "../api/user-season-queries";
import * as queries from "../api/user-season-queries";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userSeasonsSearchParams } from "../user-page-search-params";
import styles from "./u.$identifier.seasons.module.css";

export const route = defineFileRoute("/u/:identifier/seasons", {
	preload: ({ params, location }) => {
		void queries.userSeasons(
			params.identifier,
			userSeasonsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["user", "calendar"],
};

export default function UserSeasonsPage(
	props: RouteProps<"/u/:identifier/seasons"> & { children?: JSX.Element },
) {
	const { t } = useTranslation(["user"]);
	const searchParams = useLocationSearchParams(userSeasonsSearchParams);
	// null for a user without seasons
	const loadedData = createMemo(() =>
		queries.userSeasons(props.params.identifier, searchParams()),
	);
	const layoutData = useUserPageLayoutData();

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
						title={`${t("user:seasons.season")} ${data().season}`}
						subtitle={<SeasonDates season={data().season} />}
					>
						<SeasonSummaryExport
							profileUser={layoutData().user}
							season={data().season}
							seasonsParticipatedIn={data().seasonsParticipatedIn}
							hasCalculatedSkill={data().hasCalculatedSkill}
						/>
					</SubPageHeader>
					<SeasonPicker
						user={layoutData().user}
						seasonViewed={data().season}
						seasonOverviews={data().seasonOverviews}
					/>
					{data().seasonsParticipatedIn.includes(data().season) ? (
						<>
							<div
								class={styles.overview}
								data-has-team={String(Boolean(data().teamEntry))}
							>
								{data().teamEntry ? (
									<TeamRank
										season={data().season}
										teamEntry={data().teamEntry!}
									/>
								) : null}
								<SendouSection
									title={t("user:seasons.summary.activity")}
									icon={CalendarDays}
									class={styles.activity}
								>
									<SeasonActivityCalendar
										seasonDateRange={Seasons.nthToDateRange(data().season)}
										activeDays={data().activeDays}
										today={new Date()}
										monthNames="short"
										class={styles.activityCalendar}
									/>
								</SendouSection>
								<StatsPeek
									user={layoutData().user}
									season={data().season}
									peek={data().statsPeek}
								/>
							</div>
							{props.children}
						</>
					) : (
						<EmptyState navItem="sendouq">{t("user:seasons.noQ")}</EmptyState>
					)}
					<StaffDialogs
						canceledMatches={data().canceled}
						publicNotes={data().publicNotes}
					/>
				</div>
			)}
		</Show>
	);
}

function SeasonDates(props: { season: number }) {
	const { t } = useTranslation(["user"]);
	const formatDistanceToNow = useFormatDistanceToNow();
	const dateRange = () => Seasons.nthToDateRange(props.season);
	const isCurrent = () => Seasons.current()?.nth === props.season;

	return (
		<span>
			<LocaleTimeRange
				from={new Date(dateRange().starts)}
				to={new Date(dateRange().ends)}
				options={{
					day: "numeric",
					month: "short",
					year: "numeric",
				}}
				inline
			/>
			{isCurrent()
				? ` · ${t("user:seasons.ends", {
						time: formatDistanceToNow(new Date(dateRange().ends), {
							addSuffix: true,
						}),
					})}`
				: null}
		</span>
	);
}

function SeasonPicker(props: {
	user: UserPageLayoutData["user"];
	seasonViewed: number;
	seasonOverviews: UserSeasonsData["seasonOverviews"];
}) {
	const { t } = useTranslation(["user"]);

	return (
		<nav class={styles.seasonPicker} aria-label={t("user:seasons.season")}>
			<For
				each={seasonPickerItems(props.seasonOverviews)}
				keyed={(item) =>
					item.type === "CUTOFF" ? item.key : String(item.overview.season)
				}
			>
				{(item) => {
					const seasonOverview = () => {
						const current = item();
						return current.type === "SEASON" ? current.overview : null;
					};

					return (
						<Show when={seasonOverview()} fallback={<SeasonCutoff />}>
							{(overview) => (
								<a
									href={userSeasonsPage({
										user: props.user,
										season: overview().season,
									})}
									class={styles.seasonPickerItem}
									aria-current={
										overview().season === props.seasonViewed
											? "true"
											: undefined
									}
									noscroll=""
								>
									<span class="stack horizontal sm justify-between items-center">
										<span class="text-md font-bold">
											{t("user:seasons.season.short")}
											{overview().season}
										</span>
										{typeof overview().sp === "number" ? (
											<span class="text-xs text-lighter font-semi-bold">
												{overview().sp}SP
											</span>
										) : null}
									</span>
									{overview().tier ? (
										<span class="stack horizontal xs items-center text-xs text-lighter font-semi-bold">
											<TierImage tier={overview().tier!} width={20} />
											{overview().tier!.name}
											{overview().tier!.isPlus ? "+" : ""}
										</span>
									) : (
										<span class="stack horizontal xs items-center text-xs text-lighter font-semi-bold text-uppercase">
											<Image
												path={tierImageUrl("CALCULATING")}
												alt=""
												width={20}
												height={20 * 0.8675}
											/>
											{t("user:seasons.unranked")}
										</span>
									)}
								</a>
							)}
						</Show>
					);
				}}
			</For>
		</nav>
	);
}

type SeasonOverview = UserSeasonsData["seasonOverviews"][number];

/** Played seasons newest first, with a cutoff marking each run of seasons not played in between */
function seasonPickerItems(seasonOverviews: SeasonOverview[]) {
	const items: Array<
		| { type: "SEASON"; overview: SeasonOverview }
		| { type: "CUTOFF"; key: string }
	> = [];

	for (const overview of seasonOverviews.toSorted(
		(a, b) => b.season - a.season,
	)) {
		const previous = items.at(-1);
		if (
			previous?.type === "SEASON" &&
			previous.overview.season - overview.season > 1
		) {
			items.push({ type: "CUTOFF", key: `cutoff-${overview.season}` });
		}

		items.push({ type: "SEASON", overview });
	}

	return items;
}

function SeasonCutoff() {
	return (
		<svg
			class={styles.seasonCutoff}
			viewBox="0 0 12 64"
			preserveAspectRatio="none"
			aria-hidden="true"
		>
			<path
				d="M6 0 Q 11 4 6 8 T 6 16 T 6 24 T 6 32 T 6 40 T 6 48 T 6 56 T 6 64"
				fill="none"
				stroke="currentColor"
				stroke-width={2}
				stroke-linecap="round"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
	);
}

function TeamRank(props: {
	season: number;
	teamEntry: NonNullable<UserSeasonsData["teamEntry"]>;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<SendouSection
			title={t("user:seasons.summary.teamRank")}
			icon={Users}
			class={styles.teamRank}
		>
			<div class={styles.teamRankSummary}>
				{props.teamEntry.placement ? (
					<a
						href={leaderboardsPage({ season: props.season, type: "TEAM-ALL" })}
						class={styles.teamRankPlacement}
					>
						#{props.teamEntry.placement}
					</a>
				) : (
					<span class={styles.teamRankPlacement}>–</span>
				)}
				<div class={styles.teamRankDetails}>
					<span class="text-lighter">{Math.round(props.teamEntry.sp)}SP</span>
					{props.teamEntry.team ? (
						<span class={styles.teamRankTeam}>
							{props.teamEntry.team.avatarUrl ? (
								<img
									src={smallImageUrl(props.teamEntry.team.avatarUrl)}
									width={16}
									height={16}
									alt=""
									class="rounded-full"
								/>
							) : null}
							<span class={[styles.statsPeekValue, "truncate"]}>
								{props.teamEntry.team.name}
							</span>
						</span>
					) : null}
				</div>
			</div>
			<ul class={styles.teamRankMembers}>
				<For each={props.teamEntry.members} keyed={(member) => member.id}>
					{(member) => (
						<li>
							<a href={userPage(member())} class={styles.teamRankMember}>
								<Avatar user={member()} size="xxs" />
								<span class={[styles.statsPeekValue, "truncate"]}>
									{member().username}
								</span>
							</a>
						</li>
					)}
				</For>
			</ul>
		</SendouSection>
	);
}

function StatsPeek(props: {
	user: UserPageLayoutData["user"];
	season: number;
	peek: UserSeasonsData["statsPeek"];
}) {
	const { t } = useTranslation(["user", "game-misc", "weapons"]);

	return (
		<SendouSection title={t("user:seasons.summary.stats")} icon={ChartColumn}>
			<dl class={styles.statsPeekList}>
				{props.peek.bestStage ? (
					<StatsPeekItem label={t("user:seasons.summary.bestStage")}>
						<StageImage
							stageId={props.peek.bestStage.stageId}
							width={40}
							class="rounded"
						/>
						<span class={[styles.statsPeekValue, "truncate"]}>
							{t(`game-misc:STAGE_${props.peek.bestStage.stageId}`)}
						</span>
						<span class="text-lighter">
							{Math.round(props.peek.bestStage.winratePercentage)}%
						</span>
					</StatsPeekItem>
				) : null}
				{props.peek.topWeapon ? (
					<StatsPeekItem label={t("user:seasons.stats.mostPlayedWeapon")}>
						<WeaponImage
							weaponSplId={props.peek.topWeapon.weaponSplId}
							variant="badge"
							size={24}
						/>
						<span class={[styles.statsPeekValue, "truncate"]}>
							{t(`weapons:MAIN_${props.peek.topWeapon.weaponSplId}`)}
						</span>
						<span class="text-lighter">
							{Math.round(props.peek.topWeapon.usagePercentage)}%
						</span>
					</StatsPeekItem>
				) : props.peek.topMode ? (
					<StatsPeekItem label={t("user:seasons.stats.mostPlayedMode")}>
						<ModeImage mode={props.peek.topMode.mode} size={24} />
						<span class={[styles.statsPeekValue, "truncate"]}>
							{t(`game-misc:MODE_LONG_${props.peek.topMode.mode}`)}
						</span>
						<span class="text-lighter">
							{Math.round(props.peek.topMode.usagePercentage)}%
						</span>
					</StatsPeekItem>
				) : null}
				{props.peek.topMate ? (
					<StatsPeekItem label={t("user:seasons.stats.topTeammate")}>
						<Avatar user={props.peek.topMate.user} size="xxs" />
						<span class={[styles.statsPeekValue, "truncate"]}>
							{props.peek.topMate.user.username}
						</span>
						<span class="text-lighter">
							{t("user:seasons.summary.count.sets", {
								count: props.peek.topMate.setsCount,
							})}
						</span>
					</StatsPeekItem>
				) : null}
			</dl>
			<a
				href={userSeasonsStatsPage({ user: props.user, season: props.season })}
				class={styles.statsPeekLink}
			>
				{t("user:seasons.stats.seeAll")}
				<ChevronRight size={16} />
			</a>
		</SendouSection>
	);
}

function StatsPeekItem(props: { label: string; children: JSX.Element }) {
	return (
		<div class={styles.statsPeekItem}>
			<dt class="text-xs text-lighter">{props.label}</dt>
			<dd>{props.children}</dd>
		</div>
	);
}

function SeasonSummaryExport(props: {
	profileUser: UserPageLayoutData["user"];
	season: number;
	seasonsParticipatedIn: number[];
	hasCalculatedSkill: boolean;
}) {
	const { t } = useTranslation(["user"]);
	const loggedInUser = useUser();

	const isShown = () => {
		const user = loggedInUser();

		return (
			Boolean(user) &&
			user!.id === props.profileUser.id &&
			props.hasCalculatedSkill &&
			SeasonSummary.isSeasonFinished(props.season)
		);
	};

	const canExport = () => {
		const user = loggedInUser();
		if (!user) return false;

		return SeasonSummary.canExportSeasonSummary({
			loggedInUser: user,
			profileUserId: props.profileUser.id,
			season: props.season,
			seasonsParticipatedIn: props.seasonsParticipatedIn,
			hasCalculatedSkill: props.hasCalculatedSkill,
		});
	};

	return (
		<Show when={isShown()}>
			<Show
				when={canExport()}
				fallback={
					<SendouPopover
						trigger={
							<SendouButton
								size="small"
								variant="outlined"
								icon={<HardDriveDownload />}
							>
								{t("user:seasons.summary.export")}
							</SendouButton>
						}
					>
						{t("user:seasons.summary.export.supporterPerk")}
					</SendouPopover>
				}
			>
				{/* a new season gets a dialog of its own, its graphic loaded anew */}
				<For each={[props.season]}>
					{(season) => (
						<SeasonSummaryExportDialog
							profileUser={props.profileUser}
							season={season}
						/>
					)}
				</For>
			</Show>
		</Show>
	);
}

function SeasonSummaryExportDialog(props: {
	profileUser: UserPageLayoutData["user"];
	season: number;
}) {
	const { t } = useTranslation(["user"]);

	return (
		<ImageExportDialog
			trigger={
				<SendouButton
					size="small"
					variant="outlined"
					icon={<HardDriveDownload />}
				>
					{t("user:seasons.summary.export")}
				</SendouButton>
			}
			heading={t("user:seasons.summary.export")}
			filename={`season-${props.season}-summary`}
			qrCodePath={userSeasonsPage({
				user: props.profileUser,
				season: props.season,
			})}
		>
			{/* the dialog's content mounts as it opens, reading the graphic's data then */}
			<Loading>
				<LoadedSeasonSummaryGraphic
					profileUser={props.profileUser}
					season={props.season}
				/>
			</Loading>
		</ImageExportDialog>
	);
}

function LoadedSeasonSummaryGraphic(props: {
	profileUser: UserPageLayoutData["user"];
	season: number;
}) {
	const data = createMemo(() =>
		queries.seasonSummaryGraphic(
			props.profileUser.customUrl ?? String(props.profileUser.id),
			props.season,
		),
	);

	return (
		<SeasonSummaryGraphic
			user={{
				id: props.profileUser.id,
				name: props.profileUser.username,
				customUrl: props.profileUser.customUrl ?? undefined,
				countryCode: props.profileUser.country ?? undefined,
				avatarUrl: props.profileUser.avatar
					? avatarUrl(props.profileUser.avatar, "lg")
					: undefined,
			}}
			season={data().season}
			seasonDateRange={Seasons.nthToDateRange(data().season)}
			stats={data()}
		/>
	);
}

/** Staff views of the user's season, each loaded only once its dialog is opened */
function StaffDialogs(props: {
	canceledMatches: UserSeasonsData["canceled"];
	publicNotes: UserSeasonsData["publicNotes"];
}) {
	const isStaff = useHasRole("STAFF");
	const [, setParams] = useSearchParamsTyped(userSeasonsSearchParams);

	const closeDialog = () => setParams({ staffDialog: null });

	return (
		<Show when={isStaff()}>
			<div class="stack horizontal md justify-center">
				<SendouButton
					variant="minimal"
					onClick={() => setParams({ staffDialog: "canceled-matches" })}
				>
					Canceled Matches
				</SendouButton>
				<SendouButton
					variant="minimal"
					onClick={() => setParams({ staffDialog: "public-notes" })}
				>
					Public Notes
				</SendouButton>
				{props.canceledMatches ? (
					<CanceledMatchesDialog
						canceledMatches={props.canceledMatches}
						onClose={closeDialog}
					/>
				) : null}
				{props.publicNotes ? (
					<PublicNotesDialog
						publicNotes={props.publicNotes}
						onClose={closeDialog}
					/>
				) : null}
			</div>
		</Show>
	);
}

const STAFF_DIALOG_TIME_OPTIONS: Intl.DateTimeFormatOptions = {
	year: "numeric",
	month: "numeric",
	day: "numeric",
	hour: "numeric",
	minute: "numeric",
};

function CanceledMatchesDialog(props: {
	canceledMatches: NonNullable<UserSeasonsData["canceled"]>;
	onClose: () => void;
}) {
	return (
		<SendouDialog
			heading={`Season's canceled matches for this user (${props.canceledMatches.length})`}
			onClose={props.onClose}
		>
			<div class="stack lg">
				{props.canceledMatches.length === 0 ? (
					<div class="text-lighter text-sm">No canceled matches</div>
				) : null}
				<For each={props.canceledMatches} keyed={(match) => match.id}>
					{(match) => (
						<div class="stack sm">
							<div>
								<a href={sendouQMatchPage(match().id)}>#{match().id}</a>
								<LocaleTime
									date={match().createdAt}
									options={STAFF_DIALOG_TIME_OPTIONS}
								/>
							</div>
							<CancelReportsSummary cancelReports={match().cancelReports} />
						</div>
					)}
				</For>
			</div>
		</SendouDialog>
	);
}

function PublicNotesDialog(props: {
	publicNotes: NonNullable<UserSeasonsData["publicNotes"]>;
	onClose: () => void;
}) {
	return (
		<SendouDialog
			heading={`Season's SendouQ public notes by this user (${props.publicNotes.length})`}
			onClose={props.onClose}
		>
			<div class="stack md">
				{props.publicNotes.length === 0 ? (
					<div class="text-lighter text-sm">No public notes</div>
				) : null}
				<For each={props.publicNotes} keyed={(note) => note.id}>
					{(note) => (
						<div class="stack xs">
							<LocaleTime
								date={note().createdAt}
								class="text-lighter text-xs"
								options={STAFF_DIALOG_TIME_OPTIONS}
							/>
							<div class="text-sm">{note().text}</div>
						</div>
					)}
				</For>
			</div>
		</SendouDialog>
	);
}
