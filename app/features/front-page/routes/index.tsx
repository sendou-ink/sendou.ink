import type { JSX } from "@solidjs/web";
import { subMonths } from "date-fns";
import { createMemo, For, Show } from "solid-js";
import { Avatar } from "~/components/Avatar";
import { Divider } from "~/components/Divider";
import { SendouSwitch } from "~/components/elements/Switch";
import { Image } from "~/components/Image";
import { ArrowRightIcon } from "~/components/icons/ArrowRight";
import { BSKYLikeIcon } from "~/components/icons/BSKYLike";
import { BSKYReplyIcon } from "~/components/icons/BSKYReply";
import { BSKYRepostIcon } from "~/components/icons/BSKYRepost";
import { ExternalIcon } from "~/components/icons/External";
import { LocaleTimeRange } from "~/components/LocaleTimeRange";
import { globalSearchSearchParams } from "~/components/layout/global-search-search-params";
import { navItems } from "~/components/layout/nav-items";
import { Main } from "~/components/Main";
import { WeaponPoolBanner } from "~/components/WeaponPoolBanner";
import { Config } from "~/config";
import { useUser } from "~/features/auth/core/user";
import { TournamentCard } from "~/features/calendar/components/TournamentCard";
import * as feedQueries from "~/features/feed/api/feed-queries";
import { Feed } from "~/features/feed/components/Feed";
import type { FeedPageData } from "~/features/feed/core/FeedPage.server";
import { feedSearchParams } from "~/features/feed/feed-search-params";
import { PWAInstallBanner } from "~/features/front-page/components/PWAInstallBanner";
import { SplatoonRotations } from "~/features/front-page/components/SplatoonRotations";
import type * as Changelog from "~/features/front-page/core/Changelog.server";
import { leaderboardsPage } from "~/features/leaderboards/leaderboards-urls";
import * as Seasons from "~/features/mmr/core/Seasons";
import { useTranslation } from "~/modules/i18n/useTranslation";
import {
	useLocationSearchParams,
	useSearchParam,
} from "~/modules/search-params/hooks";
import styles from "~/styles/front.module.css";
import { databaseTimestampToDate } from "~/utils/dates";
import type { SendouRouteHandle } from "~/utils/remix.server";
import {
	CALENDAR_PAGE,
	LUTI_PAGE,
	navIconUrl,
	SENDOUQ_PAGE,
	sqHeaderGuyImageUrl,
	WELCOME_PAGE,
} from "~/utils/urls";
import type { LeaderboardEntry } from "../api/front-page-queries";
import * as queries from "../api/front-page-queries";

export const handle: SendouRouteHandle = {
	i18n: ["front", "game-misc", "art", "builds", "gear", "trophies"],
};

export default function FrontPage() {
	const searchParams = useLocationSearchParams(feedSearchParams);
	const feed = createMemo(() =>
		feedQueries.feedPage({
			viewAs: searchParams().viewAs,
			test: searchParams().test,
		}),
	);

	return (
		<Show
			when={feed()}
			fallback={
				<Main class={styles.frontPageContainer}>
					<LeagueBanner />
					<SeasonBanner />
					<SplatoonRotations />
					<TournamentShowcase />
					<ResultHighlights />
					<DiscoverFeatures />
					<ChangelogList />
				</Main>
			}
		>
			{(feedPage) => <FeedFrontPage data={feedPage()} />}
		</Show>
	);
}

function FeedFrontPage(props: { data: FeedPageData }) {
	const [test, setTest] = useSearchParam(feedSearchParams, "test");

	return (
		<Main bigger>
			<Feed
				data={props.data}
				canViewAs
				headerEnd={
					<SendouSwitch
						isSelected={test()}
						onChange={(isSelected) =>
							setTest(isSelected, { preventScrollReset: true })
						}
						size="small"
					>
						Test items
					</SendouSwitch>
				}
				footer={
					test() ? (
						<p class="text-xs text-lighter">
							Test items: every item type with matching rows in the database,
							seen as {props.data.viewer.username} with {props.data.friendCount}{" "}
							friends, falling back to anyone's rows when there are none for
							them. Times are relative to shortly after the latest SendouQ
							match. For production data run the dev server with
							DB_PATH=db-sandbox.sqlite3 and VITE_PROD_MODE=true.
						</p>
					) : null
				}
			/>
		</Main>
	);
}

function useSeasonData() {
	const season = Seasons.next() ?? Seasons.currentOrPrevious()!;
	const previousSeason = Seasons.previous();

	const isInFuture = new Date() < season.starts;
	const isShowingPreviousSeason = previousSeason?.nth === season.nth;

	return { season, isInFuture, isShowingPreviousSeason };
}

function SeasonDates(props: {
	season: ReturnType<typeof useSeasonData>["season"];
	class: string;
}) {
	return (
		<div class={props.class}>
			<LocaleTimeRange
				from={props.season.starts}
				to={props.season.ends}
				options={{ month: "numeric", day: "numeric" }}
				inline
			/>
		</div>
	);
}

function SeasonBanner() {
	const { t } = useTranslation(["front"]);
	const { season, isInFuture, isShowingPreviousSeason } = useSeasonData();

	if (isShowingPreviousSeason) return null;

	return (
		<div class={styles.seasonBannerMobileOnly}>
			<a href={SENDOUQ_PAGE} class={styles.seasonBanner}>
				<div class={styles.seasonBannerHeader}>
					{t("front:sq.season", { nth: season.nth })}
				</div>
				<SeasonDates season={season} class={styles.seasonBannerDates} />
				<Image
					class={styles.seasonBannerImg}
					path={sqHeaderGuyImageUrl(season.nth)}
					alt=""
					loading="eager"
				/>
			</a>
			<a href={SENDOUQ_PAGE} class={styles.seasonBannerLink}>
				<div class="stack horizontal xs items-center">
					<Image path={navIconUrl("sendouq")} width={24} alt="" />
					{isInFuture ? t("front:sq.prepare") : t("front:sq.participate")}
					<ArrowRightIcon />
				</div>
			</a>
		</div>
	);
}

function SeasonCard() {
	const { t } = useTranslation(["front", "common"]);
	const { season, isInFuture, isShowingPreviousSeason } = useSeasonData();

	if (isShowingPreviousSeason) return null;

	return (
		<div class={styles.seasonCardDesktopOnly}>
			<h2 class={styles.resultHighlightsTitle}>{t("common:pages.sendouq")}</h2>
			<a href={SENDOUQ_PAGE} class={styles.seasonCard}>
				<div class={styles.seasonCardHeader}>
					{t("front:sq.season", { nth: season.nth })}
				</div>
				<SeasonDates season={season} class={styles.seasonCardDates} />
				<Image
					class={styles.seasonCardImg}
					path={sqHeaderGuyImageUrl(season.nth)}
					alt=""
					loading="eager"
				/>
			</a>
			<a href={SENDOUQ_PAGE} class={styles.seasonCardButton}>
				<Image path={navIconUrl("sendouq")} size={16} alt="" />
				{isInFuture ? t("front:sq.prepare") : t("front:sq.participate")}
			</a>
		</div>
	);
}

function WelcomeBanner() {
	const { t } = useTranslation(["front"]);
	const user = useUser();

	const isShown = () => {
		const createdAt = user()?.createdAt;
		const isNewUser =
			typeof createdAt === "number" &&
			databaseTimestampToDate(createdAt) > subMonths(new Date(), 6);

		return !user() || isNewUser;
	};

	return (
		<Show when={isShown()}>
			<a href={WELCOME_PAGE} class={styles.welcomeBanner}>
				{t("front:welcomeBanner")}
				<ArrowRightIcon />
			</a>
		</Show>
	);
}

function LeagueBanner() {
	const showBannerFor = Config.showBannerForSeason;
	if (!showBannerFor) return null;

	return (
		<a href={LUTI_PAGE} class={styles.lutiBanner}>
			<Image path={navIconUrl("luti")} size={24} alt="" />
			Registration now open for Leagues Under The Ink (LUTI) Season{" "}
			{showBannerFor}!
		</a>
	);
}

function TournamentShowcase() {
	const { t } = useTranslation(["front"]);
	const tournaments = createMemo(() => queries.showcaseTournaments());

	return (
		<Show when={tournaments().showcase.length > 0}>
			<div class={styles.tournamentCards}>
				<div class={styles.tournamentCardsSpacer}>
					<For
						each={tournaments().showcase}
						keyed={(tournament) => tournament.id}
					>
						{(tournament) => (
							<TournamentCard tournament={tournament()} timeFormat="absolute" />
						)}
					</For>
				</div>
				<a href={CALENDAR_PAGE} class={styles.tournamentCardsViewAllCard}>
					<Image path={navIconUrl("medal")} size={36} alt="" />
					{t("front:showcase.viewAll")}
				</a>
			</div>
		</Show>
	);
}

function ResultHighlights() {
	const leaderboards = createMemo(() => queries.topLeaderboards());
	const tournaments = createMemo(() => queries.showcaseTournaments());

	const hasLeaderboards = () =>
		leaderboards().user.length > 0 && leaderboards().team.length > 0;

	return (
		<>
			<div
				class={[
					styles.resultHighlights,
					styles.resultHighlightsTop,
					"overflow-x-auto",
				]}
			>
				<SeasonCard />
				{hasLeaderboards() ? <Leaderboards /> : null}
			</div>
			{tournaments().results.length > 0 ? <TournamentResults /> : null}
		</>
	);
}

function Leaderboards() {
	const { t } = useTranslation(["front"]);
	const leaderboards = createMemo(() => queries.topLeaderboards());

	const season = Seasons.currentOrPrevious()!;

	return (
		<>
			<div class="stack sm text-center">
				<h2 class={styles.resultHighlightsTitle}>
					{t("front:leaderboards.topPlayers")}
				</h2>
				<Leaderboard
					entries={leaderboards().user}
					fullLeaderboardUrl={leaderboardsPage({
						season: season.nth,
						type: "USER",
					})}
				/>
			</div>
			<div class="stack sm text-center">
				<h2 class={styles.resultHighlightsTitle}>
					{t("front:leaderboards.topTeams")}
				</h2>
				<Leaderboard
					entries={leaderboards().team}
					fullLeaderboardUrl={leaderboardsPage({
						season: season.nth,
						type: "TEAM",
					})}
				/>
			</div>
		</>
	);
}

function TournamentResults() {
	const { t } = useTranslation(["front"]);
	const tournaments = createMemo(() => queries.showcaseTournaments());

	return (
		<div class={styles.resultHighlights}>
			<div class="stack sm text-center">
				<h2
					class={[
						styles.resultHighlightsTitle,
						styles.resultHighlightsTitleTournaments,
					]}
				>
					{t("front:showcase.results")}
				</h2>
				<div class={styles.tournamentCardsSpacer}>
					<For
						each={tournaments().results}
						keyed={(tournament) => tournament.id}
					>
						{(tournament) => <TournamentCard tournament={tournament()} />}
					</For>
				</div>
			</div>
		</div>
	);
}

function Leaderboard(props: {
	entries: LeaderboardEntry[];
	fullLeaderboardUrl: string;
}) {
	const { t } = useTranslation(["front"]);

	return (
		<div class="stack xs items-center">
			<div class={styles.leaderboard}>
				<For each={props.entries} keyed={(entry) => entry.url}>
					{(entry, index) => (
						<a
							href={entry().url}
							class="stack sm horizontal items-center text-main-forced"
						>
							<div class="mx-1">{index() + 1}</div>
							<Avatar
								url={entry().avatarUrl}
								identiconInput={entry().name}
								size="xs"
							/>
							<div class="stack items-start">
								<div class={[styles.leaderboardName, "truncate"]}>
									{entry().name}
								</div>
								<div class="text-xs font-semi-bold text-lighter">
									{entry().power.toFixed(2)}
								</div>
							</div>
						</a>
					)}
				</For>
			</div>
			<a href={props.fullLeaderboardUrl} class={styles.leaderboardViewAll}>
				<Image path={navIconUrl("leaderboards")} size={16} alt="" />
				{t("front:leaderboards.viewFull")}
			</a>
		</div>
	);
}

const DISCOVER_EXCLUDED_ITEMS = new Set(["settings", "luti"]);

function DiscoverFeatures() {
	const { t } = useTranslation(["front", "common"]);
	const weaponPool = createMemo(() => queries.ownWeaponPool());

	const filteredNavItems = navItems.filter(
		(item) => !DISCOVER_EXCLUDED_ITEMS.has(item.name),
	);

	return (
		<div class="stack md">
			<Divider smallText class="text-uppercase text-xs font-bold">
				{t("front:discover.header")}
			</Divider>
			{weaponPool() && weaponPool()!.length > 0 ? (
				<WeaponPoolBanner
					weaponIds={weaponPool()!.map((weapon) => weapon.weaponSplId)}
					weaponHref={(weaponId) =>
						globalSearchSearchParams.href("/", {
							search: "open",
							type: "weapons",
							weapon: weaponId,
						})
					}
					preventScrollReset
				/>
			) : null}
			<nav class={styles.discoverGrid}>
				{filteredNavItems.map((item) => (
					<a href={`/${item.url}`} class={styles.discoverGridItem}>
						<div class={styles.discoverGridItemImage}>
							<Image
								path={navIconUrl(item.name)}
								height={32}
								width={32}
								alt=""
							/>
						</div>
						<span>{t(`common:pages.${item.name}` as any)}</span>
					</a>
				))}
			</nav>
			<WelcomeBanner />
			<PWAInstallBanner />
		</div>
	);
}

function ChangelogList() {
	const { t } = useTranslation(["front"]);
	const changelog = createMemo(() => queries.latestChangelog());

	return (
		<Show when={changelog().length > 0}>
			<div class="stack md">
				<Divider smallText class="text-uppercase text-xs font-bold">
					{t("front:updates.header")}
				</Divider>
				<For each={changelog()} keyed={(item) => item.id}>
					{(item) => (
						<>
							<ChangelogItem item={item()} />
							<br />
						</>
					)}
				</For>
				<a
					href="https://bsky.app/hashtag/sendouink?author=sendou.ink"
					target="_blank"
					rel="noopener noreferrer"
					class="stack horizontal sm mx-auto text-xs font-bold"
				>
					{t("front:updates.viewPast")}{" "}
					<ExternalIcon class={styles.externalLinkIcon} />
				</a>
			</div>
		</Show>
	);
}

const ADMIN_PFP_URL =
	"https://cdn.discordapp.com/avatars/79237403620945920/6fc41a44b069a0d2152ac06d1e496c6c.webp?size=80";

function ChangelogItem(props: { item: Changelog.ChangelogItem }) {
	return (
		<div class="stack sm horizontal">
			<Avatar size="sm" url={ADMIN_PFP_URL} />
			<div class="whitespace-pre-wrap">
				<div class="font-bold">
					Sendou{" "}
					<span class="text-xs text-lighter">
						{props.item.createdAtRelative}
					</span>
				</div>
				{props.item.text}
				{props.item.images.length > 0 ? (
					<div class="mt-4 stack horizontal sm flex-wrap">
						<For each={props.item.images} keyed={(image) => image.thumb}>
							{(image) => (
								<img
									src={image().thumb}
									alt=""
									class={styles.changeLogImg}
									loading="lazy"
								/>
							)}
						</For>
					</div>
				) : null}
				<div class="mt-4 stack xxl horizontal">
					<BSKYIconLink
						count={props.item.stats.replies}
						postUrl={props.item.postUrl}
					>
						<BSKYReplyIcon />
					</BSKYIconLink>
					<BSKYIconLink
						count={props.item.stats.reposts}
						postUrl={props.item.postUrl}
					>
						<BSKYRepostIcon />
					</BSKYIconLink>
					<BSKYIconLink
						count={props.item.stats.likes}
						postUrl={props.item.postUrl}
					>
						<BSKYLikeIcon />
					</BSKYIconLink>
				</div>
			</div>
		</div>
	);
}

function BSKYIconLink(props: {
	children: JSX.Element;
	count: number;
	postUrl: string;
}) {
	return (
		<a
			href={props.postUrl}
			target="_blank"
			rel="noopener noreferrer"
			class={styles.changeLogIconButton}
		>
			{props.children}
			<span class={props.count === 0 ? "invisible" : ""}>{props.count}</span>
		</a>
	);
}
