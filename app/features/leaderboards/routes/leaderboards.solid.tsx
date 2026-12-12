// twin-of: leaderboards.tsx@e3163ea25872

import { For } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { EmptyState } from "~/components/EmptyState";
import { SendouButton } from "~/components/elements/Button";
import {
	SendouChipRadio,
	SendouChipRadioGroup,
} from "~/components/elements/ChipRadio";
import { SendouMenu, SendouMenuItem } from "~/components/elements/Menu";
import { SendouPopover } from "~/components/elements/Popover";
import {
	SendouTab,
	SendouTabList,
	SendouTabPanel,
	SendouTabs,
} from "~/components/elements/Tabs";
import { WithTriggerProps } from "~/components/elements/Trigger";
import { Image, ModeImage, TierImage } from "~/components/Image";
import {
	Ban,
	MoreHorizontal,
	RotateCcw,
	TriangleAlert,
} from "~/components/icons/lucide";
import { Main } from "~/components/Main";
import {
	RankTable,
	RankTableDividerRow,
	RankTableInnerRow,
	RankTableRank,
	RankTableRow,
	RankTableWeaponImage,
} from "~/components/RankTable";
import { WeaponSelect } from "~/components/WeaponSelect";
import { SeasonSelect } from "~/features/mmr/components/SeasonSelect";
import * as Seasons from "~/features/mmr/core/Seasons";
import { ordinalToSp } from "~/features/mmr/mmr-utils";
import type { SkillTierInterval } from "~/features/mmr/tiered.server";
import { topSearchPlayerPage } from "~/features/top-search/top-search-urls";
import { userSeasonsPage } from "~/features/user-page/user-page-urls";
import { useLoaderData } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { rankedModesShort } from "~/modules/in-game-lists/modes";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import { useHasRole } from "~/modules/permissions/hooks";
import {
	useSearchParam,
	useSearchParamsTyped,
} from "~/modules/search-params/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags, ogPageImage, type SerializeFrom } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	LEADERBOARDS_PAGE,
	navIconUrl,
	teamPage,
	userPage,
	weaponCategoryUrl,
} from "~/utils/urls";
import { InfoPopover } from "../../../components/InfoPopover";
import { TopTenPlayer } from "../components/TopTenPlayer";
import type { XPLeaderboardItem } from "../LeaderboardRepository.server";
import { TEAM_LEADERBOARD_QUALIFYING_COUNT } from "../leaderboards-constants";
import { leaderboardsActionSchema } from "../leaderboards-schemas";
import { leaderboardsSearchParams } from "../leaderboards-search-params";
import { seasonHasTopTen } from "../leaderboards-utils";
import type { loader } from "../loaders/leaderboards.server";
import leaderboardsStyles from "./leaderboards.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["vods"],
	breadcrumb: () => ({
		imgPath: navIconUrl("leaderboards"),
		href: LEADERBOARDS_PAGE,
		type: "IMAGE",
	}),
};

export const meta: MetaFunction = (args) => {
	const data = args.loaderData as SerializeFrom<typeof loader> | null;

	if (!data) return [];

	return metaTags({
		title: "Leaderboards",
		ogTitle: "Splatoon leaderboards",
		description:
			"Leaderboards of top Splatoon players ranked by their X Battle placements as well as tournament and SendouQ results. Categories per weapon and mode.",
		image: ogPageImage("leaderboards"),
		location: args.location,
	});
};

type LoaderData = SerializeFrom<typeof loader>;
type UserLeaderboardEntry = NonNullable<LoaderData["userLeaderboard"]>[number];
type TeamLeaderboardEntry = NonNullable<LoaderData["teamLeaderboard"]>[number];

export default function LeaderboardsPage() {
	const { t } = useTranslation(["common"]);
	const [params, setParams] = useSearchParamsTyped(leaderboardsSearchParams);
	const data = useLoaderData<typeof loader>();

	const isAllUserLeaderboard = () => params().type === "USER";

	const selectedTab = () =>
		params().type.startsWith("XP")
			? "XP"
			: params().type.startsWith("TEAM")
				? "TEAMS"
				: "PLAYERS";

	const showTopTen = () =>
		Boolean(
			seasonHasTopTen(data.season) &&
				isAllUserLeaderboard() &&
				data.userLeaderboard,
		);

	const renderNoEntries = () =>
		(data.userLeaderboard && data.userLeaderboard.length === 0) ||
		(data.teamLeaderboard && data.teamLeaderboard.length === 0);

	const topTenEntries = () =>
		(data.userLeaderboard ?? []).filter((_, i) => i <= 9);

	return (
		<Main halfWidth class="stack lg">
			<SendouTabs
				selectedKey={selectedTab()}
				onSelectionChange={(key) => {
					if (key === selectedTab()) return;
					if (key === "PLAYERS") return setParams({ type: "USER" });
					if (key === "TEAMS") return setParams({ type: "TEAM" });
					setParams({ type: "XP-ALL", season: null });
				}}
			>
				<SendouTabList>
					<SendouTab
						id="PLAYERS"
						icon={<Image path={navIconUrl("sendouq")} alt="" width={16} />}
					>
						{t("common:leaderboard.tabs.players")}
					</SendouTab>
					<SendouTab
						id="TEAMS"
						icon={<Image path={navIconUrl("sendouq")} alt="" width={16} />}
					>
						{t("common:leaderboard.tabs.teams")}
					</SendouTab>
					<SendouTab
						id="XP"
						icon={<Image path={navIconUrl("xsearch")} alt="" width={16} />}
					>
						{t("common:leaderboard.tabs.xp")}
					</SendouTab>
				</SendouTabList>
				<SendouTabPanel id="PLAYERS">
					<div class="stack md">
						<LeaderboardSeasonSelect />
						<WeaponCategoryFilter />
					</div>
				</SendouTabPanel>
				<SendouTabPanel id="TEAMS">
					<div class="stack md">
						<LeaderboardSeasonSelect />
						<TeamScopeFilter />
					</div>
				</SendouTabPanel>
				<SendouTabPanel id="XP">
					<div class="stack md">
						<XPModeFilter />
						<XPWeaponSelect />
					</div>
				</SendouTabPanel>
			</SendouTabs>
			{showTopTen() ? (
				<div class="stack lg mx-auto">
					<For
						each={topTenEntries()}
						keyed={(entry) => `${entry.id}-${data.season}`}
					>
						{(entry, i) => (
							<a href={userSeasonsPage({ user: entry(), season: data.season })}>
								<TopTenPlayer
									placement={i() + 1}
									power={entry().power}
									season={data.season}
								/>
							</a>
						)}
					</For>
				</div>
			) : null}

			{data.ownEntryPeek ? (
				<OwnEntryPeek
					entry={data.ownEntryPeek.entry}
					nextTier={data.ownEntryPeek.nextTier}
				/>
			) : null}

			{data.userLeaderboard ? (
				<PlayersTable
					entries={data.userLeaderboard}
					showTiers={isAllUserLeaderboard()}
					showingTopTen={showTopTen()}
				/>
			) : null}
			{data.teamLeaderboard ? (
				<TeamTable
					entries={data.teamLeaderboard}
					showQualificationDividers={params().type !== "TEAM-ALL"}
				/>
			) : null}
			{data.xpLeaderboard ? <XPTable entries={data.xpLeaderboard} /> : null}

			{renderNoEntries() ? (
				<EmptyState navItem="leaderboards">
					{data.userLeaderboard
						? t("common:leaderboard.noPlayers")
						: t("common:leaderboard.noTeams")}
				</EmptyState>
			) : null}

			{!data.xpLeaderboard && data.season === Seasons.current()?.nth ? (
				<div class="text-xs text-lighter text-center">
					{t("common:leaderboard.updateInfo")}
				</div>
			) : null}
		</Main>
	);
}

function LeaderboardSeasonSelect() {
	const { t } = useTranslation(["common"]);
	const data = useLoaderData<typeof loader>();
	const [, setParams] = useSearchParamsTyped(leaderboardsSearchParams);

	return (
		<SeasonSelect
			label={t("common:leaderboard.season")}
			season={data.season}
			onChange={(season) => setParams({ season })}
		/>
	);
}

function WeaponCategoryFilter() {
	const { t } = useTranslation(["common"]);
	const [params, setParams] = useSearchParamsTyped(leaderboardsSearchParams);

	return (
		<SendouChipRadioGroup wrap>
			<SendouChipRadio
				name="weapon-category"
				value="ALL"
				checked={params().type === "USER"}
				onChange={() => setParams({ type: "USER" })}
			>
				{t("common:leaderboard.filter.all")}
			</SendouChipRadio>
			{weaponCategories.map((category) => (
				<SendouChipRadio
					name="weapon-category"
					value={category.name}
					checked={params().type === `USER-${category.name}`}
					onChange={() => setParams({ type: `USER-${category.name}` })}
				>
					<span class="stack horizontal xs items-center">
						<Image path={weaponCategoryUrl(category.name)} size={18} alt="" />
						{t(`common:weapon.category.${category.name}`)}
					</span>
				</SendouChipRadio>
			))}
		</SendouChipRadioGroup>
	);
}

function TeamScopeFilter() {
	const { t } = useTranslation(["common"]);
	const [params, setParams] = useSearchParamsTyped(leaderboardsSearchParams);

	return (
		<SendouChipRadioGroup>
			<SendouChipRadio
				name="team-scope"
				value="TEAM"
				checked={params().type === "TEAM"}
				onChange={() => setParams({ type: "TEAM" })}
			>
				{t("common:leaderboard.teams.best")}
			</SendouChipRadio>
			<SendouChipRadio
				name="team-scope"
				value="TEAM-ALL"
				checked={params().type === "TEAM-ALL"}
				onChange={() => setParams({ type: "TEAM-ALL" })}
			>
				{t("common:leaderboard.teams.all")}
			</SendouChipRadio>
		</SendouChipRadioGroup>
	);
}

function XPModeFilter() {
	const { t } = useTranslation(["common", "game-misc"]);
	const [params, setParams] = useSearchParamsTyped(leaderboardsSearchParams);

	return (
		<SendouChipRadioGroup wrap>
			<SendouChipRadio
				name="xp-mode"
				value="XP-ALL"
				checked={params().type === "XP-ALL"}
				onChange={() => setParams({ type: "XP-ALL" })}
			>
				{t("common:leaderboard.filter.allModes")}
			</SendouChipRadio>
			{rankedModesShort.map((mode) => (
				<SendouChipRadio
					name="xp-mode"
					value={`XP-MODE-${mode}`}
					checked={params().type === `XP-MODE-${mode}`}
					onChange={() => setParams({ type: `XP-MODE-${mode}` })}
				>
					<span class="stack horizontal xs items-center">
						<ModeImage mode={mode} size={18} />
						{t(`game-misc:MODE_LONG_${mode}`)}
					</span>
				</SendouChipRadio>
			))}
		</SendouChipRadioGroup>
	);
}

function XPWeaponSelect() {
	const [params, setParams] = useSearchParamsTyped(leaderboardsSearchParams);

	const selectedWeaponId = () =>
		params().type.startsWith("XP-WEAPON")
			? (Number(params().type.split("-")[2]) as MainWeaponId)
			: null;

	return (
		<WeaponSelect
			clearable
			value={selectedWeaponId()}
			onChange={(weaponId) =>
				setParams({
					type: weaponId === null ? "XP-ALL" : `XP-WEAPON-${weaponId}`,
				})
			}
		/>
	);
}

function TierHeader(props: {
	tier: NonNullable<UserLeaderboardEntry["firstOfTier"]>;
}) {
	return (
		<div class={leaderboardsStyles.tierHeader}>
			<TierImage tier={props.tier} width={32} />
			{props.tier.name}
			{props.tier.isPlus ? "+" : ""}
		</div>
	);
}

function OwnEntryPeek(props: {
	entry: UserLeaderboardEntry;
	nextTier?: SkillTierInterval;
}) {
	const data = useLoaderData<typeof loader>();

	return (
		<div>
			{props.entry.firstOfTier ? (
				<TierHeader tier={props.entry.firstOfTier} />
			) : null}
			<div>
				<RankTableRow
					to={userSeasonsPage({ user: props.entry, season: data.season })}
				>
					<RankTableInnerRow>
						<RankTableRank>{props.entry.placementRank}</RankTableRank>
						<div>
							<Avatar size="xxs" user={props.entry} />
						</div>
						{typeof props.entry.weaponSplId === "number" ? (
							<RankTableWeaponImage weaponSplId={props.entry.weaponSplId} />
						) : null}
						<div class="truncate">{props.entry.username}</div>
						<div class={leaderboardsStyles.tablePower}>{props.entry.power}</div>
					</RankTableInnerRow>
				</RankTableRow>
			</div>
			{props.nextTier ? (
				<div class="text-xs text-lighter ml-auto stack items-end">
					{props.nextTier.name}
					{props.nextTier.isPlus ? "+" : ""} @{" "}
					{ordinalToSp(props.nextTier.neededOrdinal!)}
					SP
				</div>
			) : null}
		</div>
	);
}

function PlayersTable(props: {
	entries: NonNullable<LoaderData["userLeaderboard"]>;
	showTiers?: boolean;
	showingTopTen?: boolean;
}) {
	const data = useLoaderData<typeof loader>();

	// hide normal rows that are showed in "fancy" top 10 format
	const visibleEntries = () =>
		props.entries.filter((_, i) => !props.showingTopTen || i > 9);

	return (
		<RankTable>
			<For each={visibleEntries()} keyed={(entry) => entry.entryId}>
				{(entry) => (
					<>
						{entry().firstOfTier && props.showTiers ? (
							<TierHeader tier={entry().firstOfTier!} />
						) : null}
						<RankTableRow
							to={userSeasonsPage({ user: entry(), season: data.season })}
						>
							<RankTableInnerRow>
								<RankTableRank>{entry().placementRank}</RankTableRank>
								<div>
									<Avatar size="xxs" user={entry()} />
								</div>
								{typeof entry().weaponSplId === "number" ? (
									<RankTableWeaponImage weaponSplId={entry().weaponSplId!} />
								) : null}
								<div class="truncate">{entry().username}</div>
								{entry().pendingPlusTier ? (
									<div class="text-xs text-theme whitespace-nowrap">
										➜ +{entry().pendingPlusTier}
									</div>
								) : null}
								<div class={leaderboardsStyles.tablePower}>
									{entry().power.toFixed(2)}
								</div>
							</RankTableInnerRow>
						</RankTableRow>
					</>
				)}
			</For>
		</RankTable>
	);
}

function TeamTable(props: {
	entries: NonNullable<LoaderData["teamLeaderboard"]>;
	showQualificationDividers?: boolean;
}) {
	const { t } = useTranslation(["common"]);
	const data = useLoaderData<typeof loader>();
	const [type] = useSearchParam(leaderboardsSearchParams, "type");
	const isStaff = useHasRole("STAFF");
	const showStaffActions = () => isStaff() && type() !== "TEAM-ALL";
	const isCurrentSeason = () => data.season === Seasons.current()?.nth;
	const showQualificationDividers = () =>
		props.showQualificationDividers &&
		isCurrentSeason() &&
		props.entries.length > 20;

	return (
		<RankTable>
			<For each={props.entries} keyed={(entry) => entry.entryId}>
				{(entry) => (
					<>
						<RankTableRow>
							<RankTableInnerRow>
								<RankTableRank>
									{entry().userIdsWithoutEnoughSets.length > 0 ? (
										<NotEnoughSetsWarning entry={entry()} />
									) : (
										entry().placementRank
									)}
								</RankTableRank>
								{entry().team?.avatarUrl ? (
									<a
										href={teamPage(entry().team!.customUrl)}
										title={entry().team!.name}
									>
										<Avatar
											size="xxs"
											url={entry().team!.avatarUrl}
											class={leaderboardsStyles.avatar}
										/>
									</a>
								) : (
									<div class={leaderboardsStyles.avatarPlaceholder} />
								)}
								<div
									class={[
										"text-xs",
										leaderboardsStyles.roster,
										{ [leaderboardsStyles.skippedTeam]: entry().isSkipped },
									]}
								>
									<For each={entry().members} keyed={(member) => member.id}>
										{(member, i) => (
											<>
												<a href={userPage(member())}>{member().username}</a>
												{i() !== entry().members.length - 1 ? ", " : null}
											</>
										)}
									</For>
								</div>
								<div class={leaderboardsStyles.tablePower}>
									{entry().power.toFixed(2)}
								</div>
								{showStaffActions() ? <TeamStaffMenu entry={entry()} /> : null}
							</RankTableInnerRow>
						</RankTableRow>
						{entry().placementRank === TEAM_LEADERBOARD_QUALIFYING_COUNT &&
						showQualificationDividers() ? (
							<RankTableDividerRow>
								{t("common:leaderboard.qualification")}
								<InfoPopover tiny>
									{t("common:leaderboard.qualification.info")}
								</InfoPopover>
							</RankTableDividerRow>
						) : null}
					</>
				)}
			</For>
		</RankTable>
	);
}

function NotEnoughSetsWarning(props: { entry: TeamLeaderboardEntry }) {
	const { t } = useTranslation(["common"]);

	const membersWithoutEnoughSets = () =>
		props.entry.members.filter((member) =>
			props.entry.userIdsWithoutEnoughSets.includes(member.id),
		);

	return (
		<SendouPopover
			trigger={
				<WithTriggerProps>
					{(triggerProps) => (
						<button
							type="button"
							class={leaderboardsStyles.notEnoughSetsTrigger}
							aria-label={t("common:leaderboard.notEnoughSets.label")}
							{...triggerProps}
						>
							<TriangleAlert size={16} />
						</button>
					)}
				</WithTriggerProps>
			}
		>
			<div
				class={["stack sm text-sm", leaderboardsStyles.notEnoughSetsContent]}
			>
				<div>{t("common:leaderboard.notEnoughSets.info")}</div>
				<ul class={leaderboardsStyles.notEnoughSetsList}>
					<For each={membersWithoutEnoughSets()} keyed={(member) => member.id}>
						{(member) => <li>{member().username}</li>}
					</For>
				</ul>
			</div>
		</SendouPopover>
	);
}

function TeamStaffMenu(props: { entry: TeamLeaderboardEntry }) {
	const data = useLoaderData<typeof loader>();
	const { submit } = useActionSubmit(leaderboardsActionSchema, {
		encType: "application/json",
	});

	const fields = () => ({
		season: data.season,
		identifier: props.entry.identifier,
	});

	return (
		<SendouMenu
			trigger={
				<SendouButton
					size="miniscule"
					variant="outlined"
					icon={<MoreHorizontal />}
					aria-label="Actions"
				/>
			}
		>
			{props.entry.isSkipped ? (
				<SendouMenuItem
					icon={<RotateCcw />}
					onAction={() => submit("UNSKIP_TEAM", fields())}
				>
					Unskip
				</SendouMenuItem>
			) : (
				<SendouMenuItem
					icon={<Ban />}
					isDestructive
					onAction={() => submit("SKIP_TEAM", fields())}
				>
					Skip
				</SendouMenuItem>
			)}
		</SendouMenu>
	);
}

function XPTable(props: { entries: XPLeaderboardItem[] }) {
	return (
		<RankTable>
			<For each={props.entries} keyed={(entry) => entry.entryId}>
				{(entry) => (
					<RankTableRow to={topSearchPlayerPage(entry().playerId)}>
						<RankTableInnerRow>
							<RankTableRank>{entry().placementRank}</RankTableRank>
							{entry().id ? (
								<Avatar size="xxs" user={entry() as any} />
							) : (
								<div class={leaderboardsStyles.avatarPlaceholder} />
							)}
							<RankTableWeaponImage weaponSplId={entry().weaponSplId} />
							<div>{entry().name}</div>
							<div class={leaderboardsStyles.tablePower}>
								{entry().power.toFixed(1)}
							</div>
						</RankTableInnerRow>
					</RankTableRow>
				)}
			</For>
		</RankTable>
	);
}
