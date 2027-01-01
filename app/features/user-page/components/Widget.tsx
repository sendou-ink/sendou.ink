import type { JSX } from "@solidjs/web";
import * as R from "remeda";
import { createMemo, createSignal, For, Loading, lazy } from "solid-js";
import { BuildCard } from "~/components/BuildCard";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { SendouPopover } from "~/components/elements/Popover";
import {
	Image,
	ModeImage,
	SpecialWeaponImage,
	StageImage,
	SubWeaponImage,
	WeaponImage,
} from "~/components/Image";
import { BskyIcon } from "~/components/icons/Bsky";
import { DiscordIcon } from "~/components/icons/Discord";
import {
	Check,
	Clipboard,
	Link2 as LinkIcon,
	Pencil,
	SquareArrowOutUpRight,
} from "~/components/icons/lucide";
import { TwitchIcon } from "~/components/icons/Twitch";
import { YouTubeIcon } from "~/components/icons/YouTube";
import { LocaleTime } from "~/components/LocaleTime";
import { Pagination } from "~/components/Pagination";
import { Placement } from "~/components/Placement";
import { UserLink } from "~/components/UserLink";
import type { Tables } from "~/db/tables";
import { userArtPage } from "~/features/art/art-urls";
import { BadgeDisplay } from "~/features/badges/components/BadgeDisplay";
import { lfgSearchParams } from "~/features/lfg/lfg-search-params";
import { StreamPlatformIcon } from "~/features/live-streams/components/StreamPlatformIcon";
import { StreamWatchLinks } from "~/features/live-streams/components/StreamWatchLinks";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import { tierListMakerSearchParams } from "~/features/tier-list-maker/tier-list-maker-search-params";
import { DivisionImage } from "~/features/top-search/components/DivisionImage";
import { topSearchPlayerPage } from "~/features/top-search/top-search-urls";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { tournamentOrganizationPage } from "~/features/tournament-organization/tournament-organization-urls";
import { VodListing } from "~/features/vods/components/VodListing";
import { useDateTimeFormat } from "~/hooks/intl/useDateTimeFormat";
import { useAutoRerender } from "~/hooks/useAutoRerender";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useMainContentWidth } from "~/hooks/useMainContentWidth";
import { usePagination } from "~/hooks/usePagination";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { rawSensToString } from "~/utils/strings";
import { assertUnreachable } from "~/utils/types";
import {
	calendarEventPage,
	controllerImageUrl,
	gameBadgeUrl,
	LEADERBOARDS_PAGE,
	LFG_PAGE,
	modeImageUrl,
	navIconUrl,
	smallImageFileName,
	smallImageUrl,
	teamPage,
	userBuildsPage,
	userResultsPage,
	userVodsPage,
} from "~/utils/urls";
import * as queries from "../api/user-page-queries";
import * as Countdown from "../core/widgets/countdown";
import type { LoadedWidget } from "../core/widgets/types";
import styles from "./Widget.module.css";

// lazy so the markdown parser and WebGL trophy renderer only load for the few profiles showing them; a plain
// import thunk with `export` lets hydration preload the module the server rendered
const Markdown = lazy(() => import("~/components/Markdown"), {
	export: "Markdown",
});
const TrophyDisplay = lazy(
	() => import("~/features/trophies/components/TrophyDisplay"),
	{ export: "TrophyDisplay" },
);
// lazy so the form fields and widget schemas stay out of the profile for its visitors
const EditWidgetDialog = lazy(() => import("./EditWidgetDialog"), {
	export: "EditWidgetDialog",
});

export function Widget(props: {
	widget: LoadedWidget;
	user: Pick<Tables["User"], "id" | "customUrl">;
	/** Keyed by badge id */
	gameBadgeNames: Record<string, string>;
	isOwnPage: boolean;
}) {
	const { t } = useTranslation([
		"user",
		"badges",
		"team",
		"org",
		"lfg",
		"common",
	]);
	const [isEditing, setIsEditing] = createSignal(false);
	const { formatter: patronStartedAtFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		year: "numeric",
	});

	const content = (widget: LoadedWidget): JSX.Element => {
		switch (widget.id) {
			case "bio":
				return <article>{widget.data.bio}</article>;
			case "bio-md":
				return (
					<article class={styles.markdown}>
						<Loading fallback={null}>
							<Markdown>{widget.data.bio ?? ""}</Markdown>
						</Loading>
					</article>
				);
			case "trophies-owned":
				return (
					<Loading fallback={null}>
						<TrophyDisplay trophies={widget.data} ownerUserId={props.user.id} />
					</Loading>
				);
			case "trophies-authored":
				return (
					<Loading fallback={null}>
						<TrophyDisplay trophies={widget.data} />
					</Loading>
				);
			case "badges-owned":
			case "badges-authored":
			case "badges-managed":
				return <BadgeDisplay badges={widget.data} />;
			case "teams":
				return (
					<Memberships
						memberships={widget.data.map((team) => ({
							id: team.id,
							url: teamPage(team.customUrl),
							name: team.name,
							logoUrl: team.logoUrl,
							roleDisplayName:
								team.customRole ??
								(team.role ? t(`team:roles.${team.role}`) : null),
						}))}
					/>
				);
			case "organizations":
				return (
					<Memberships
						memberships={widget.data.map((org) => ({
							id: org.id,
							url: tournamentOrganizationPage({
								organizationSlug: org.slug,
							}),
							name: org.name,
							logoUrl: org.logoUrl,
							roleDisplayName:
								org.roleDisplayName ?? t(`org:roles.${org.role}`),
						}))}
					/>
				);
			case "peak-sp":
				if (!widget.data) return null;
				return (
					<BigValue
						value={widget.data.peakSp}
						unit="SP"
						footer={`${widget.data.tierName}${widget.data.isPlus ? "+" : ""} / ${t("user:seasons.season.short")}${widget.data.season}`}
					/>
				);
			case "top-10-seasons":
			case "top-100-seasons":
				if (!widget.data) return null;
				return (
					<BigValue
						value={widget.data.times}
						footer={[...widget.data.seasons]
							.sort((a, b) => a - b)
							.map((s) => `S${s}`)
							.join(" ")}
					/>
				);
			case "peak-xp":
				if (!widget.data) return null;
				return (
					<BigValue
						value={widget.data.peakXp}
						unit="XP"
						footer={`${widget.data.division}${widget.data.topRating ? ` / #${widget.data.topRating}` : ""}`}
					/>
				);
			case "peak-xp-unverified":
				return (
					<BigValue
						value={widget.data.peakXp}
						unit="XP"
						footer={
							widget.data.division === "tentatek" ? "Tentatek" : "Takoroka"
						}
					/>
				);
			case "peak-xp-weapon":
				if (!widget.data) return null;
				return (
					<PeakXpWeapon
						weaponSplId={widget.data.weaponSplId as MainWeaponId}
						peakXp={widget.data.peakXp}
						leaderboardPosition={widget.data.leaderboardPosition}
					/>
				);
			case "highlighted-results":
				return <HighlightedResults results={widget.data} />;
			case "placement-results":
				if (!widget.data) return null;
				return (
					<PlacementResults
						placements={widget.data.placements}
						footer={
							typeof widget.data.total === "number"
								? t("user:widget.placement-results.total", {
										count: widget.data.total,
									})
								: undefined
						}
					/>
				);
			case "lobby-results":
				if (!widget.data) return null;
				return (
					<PlacementResults
						placements={widget.data.placements}
						footer={
							typeof widget.data.total === "number"
								? t("user:widget.lobby-results.total", {
										count: widget.data.total,
									})
								: undefined
						}
					/>
				);
			case "patron-since": {
				const patronSince = widget.data;
				if (!patronSince) return null;
				return (
					<BigValue
						value={patronStartedAtFormatter().format(patronSince) ?? ""}
					/>
				);
			}
			case "join-date":
				if (!widget.data) return null;
				return (
					<BigValue
						value={`#${widget.data.joinOrder}`}
						footer={widget.data.isSpl2 ? "SPL2" : undefined}
					/>
				);
			case "timezone":
				return <TimezoneWidget timezone={widget.data.timezone} />;
			case "favorite-stage":
				return <FavoriteStageWidget stageId={widget.data.stageId as StageId} />;
			case "videos":
				return <Videos videos={widget.data} />;
			case "lfg-posts":
				return <LFGPosts posts={widget.data} />;
			case "top-500-weapons":
				if (!widget.data) return null;
				return <Top500Weapons weaponIds={widget.data} />;
			case "top-500-weapons-shooters":
			case "top-500-weapons-blasters":
			case "top-500-weapons-rollers":
			case "top-500-weapons-brushes":
			case "top-500-weapons-chargers":
			case "top-500-weapons-sloshers":
			case "top-500-weapons-splatlings":
			case "top-500-weapons-dualies":
			case "top-500-weapons-brellas":
			case "top-500-weapons-stringers":
			case "top-500-weapons-splatanas": {
				if (!widget.data) return null;

				return (
					<Top500Weapons
						weaponIds={widget.data.weaponIds}
						count={widget.data.weaponIds.length}
						total={widget.data.total}
					/>
				);
			}
			case "x-rank-peaks":
				return <XRankPeaks peaks={widget.data} />;
			case "builds":
				return <Builds builds={widget.data} />;
			case "weapon-pool":
				return <WeaponPool weapons={widget.data} />;
			case "custom-kits":
				return <CustomKits kits={widget.data} />;
			case "sens":
				return <SensWidget data={widget.data} />;
			case "art":
				return <ArtWidget arts={widget.data} />;
			case "commissions":
				if (!widget.data) return null;
				return <CommissionsWidget data={widget.data} />;
			case "social-links":
				return <SocialLinksWidget data={widget.data} />;
			case "links":
				return <LinksWidget links={widget.data} />;
			case "tier-list":
				return <TierListWidget searchParams={widget.data.searchParams} />;
			case "game-badges":
			case "game-badges-small":
				return (
					<GameBadgesDisplay
						badgeIds={widget.data}
						names={props.gameBadgeNames}
					/>
				);
			case "friends":
				return <FriendsWidget friends={widget.data} />;
			case "luti-div":
				if (!widget.data) return null;
				return (
					<BigValue
						value={`Div ${widget.data.div}`}
						footer={
							widget.data.divSeason
								? t("user:widget.luti-div.season", {
										season: widget.data.divSeason,
									})
								: undefined
						}
					/>
				);
			case "map-mode-preferences":
				return <MapModePreferencesWidget rows={widget.data} />;
			case "live-stream":
				if (!widget.data) return null;
				return <LiveStreamWidget streamer={widget.data} />;
			case "countdown":
				return (
					<CountdownWidget title={widget.data.title} date={widget.data.date} />
				);
			case "markdown":
				return (
					<article class={styles.markdown}>
						<Loading fallback={null}>
							<Markdown>{widget.data.content}</Markdown>
						</Loading>
					</article>
				);
			default:
				assertUnreachable(widget);
		}
	};

	const widgetLink = () => {
		const widget = props.widget;
		switch (widget.id) {
			case "videos":
				return userVodsPage(props.user);
			case "x-rank-peaks":
				return widget.data.length > 0
					? topSearchPlayerPage(widget.data[0].playerId)
					: null;
			case "highlighted-results":
				return userResultsPage(props.user);
			case "placement-results":
				return userResultsPage(props.user);
			case "builds":
				return userBuildsPage(props.user);
			case "peak-xp-weapon":
				return widget.data
					? `${LEADERBOARDS_PAGE}?type=XP-WEAPON-${widget.data.weaponSplId}`
					: null;
			case "art":
				return widget.data.length > 0 ? userArtPage(props.user) : null;
			default:
				return null;
		}
	};

	// saving one widget refetches them all, unchanged ones keep their state (e.g. pagination)
	const changedWidget = createMemo(() => props.widget, {
		equals: R.isDeepEqual,
	});

	const widgetName = () => t(`user:widget.${props.widget.id}`);

	return (
		<>
			{isWidgetEmpty(props.widget) ? null : (
				<div class={styles.widget} data-testid={`widget-${props.widget.id}`}>
					<div class={styles.header}>
						<h2 class={styles.headerText}>{widgetName()}</h2>
						<div class={styles.headerActions}>
							{widgetLink() ? (
								<a href={widgetLink()!} class={styles.headerLink}>
									{t("user:widget.link.all")}
								</a>
							) : null}
							{props.isOwnPage && props.widget.hasSettings ? (
								<SendouButton
									variant="minimal"
									size="miniscule"
									shape="circle"
									class={styles.editButton}
									icon={<Pencil />}
									aria-label={`${t("common:actions.edit")} ${widgetName()}`}
									onPointerEnter={preloadEditWidgetDialog}
									onFocus={preloadEditWidgetDialog}
									onClick={() => setIsEditing(true)}
									testId={`edit-widget-${props.widget.id}`}
								/>
							) : null}
						</div>
					</div>
					<div class={styles.content}>{content(changedWidget())}</div>
				</div>
			)}
			{/* outside of the widget so that emptying it doesn't unmount the dialog mid-save */}
			{isEditing() ? (
				<Loading>
					<EditWidgetDialog
						widgetId={props.widget.id}
						onClose={() => setIsEditing(false)}
					/>
				</Loading>
			) : null}
		</>
	);
}

function preloadEditWidgetDialog() {
	void EditWidgetDialog.preload();
	void queries.widgetsForm();
}

/** Whether the widget renders nothing (the whole widget is then left out). */
function isWidgetEmpty(widget: LoadedWidget) {
	switch (widget.id) {
		case "bio":
		case "bio-md":
			return !widget.data.bio;
		case "markdown":
			return !widget.data.content;
		case "trophies-owned":
		case "trophies-authored":
		case "badges-owned":
		case "badges-authored":
		case "badges-managed":
		case "teams":
		case "organizations":
		case "highlighted-results":
		case "videos":
		case "lfg-posts":
		case "x-rank-peaks":
		case "builds":
		case "weapon-pool":
		case "custom-kits":
		case "art":
		case "links":
		case "game-badges":
		case "game-badges-small":
		case "friends":
		case "map-mode-preferences":
		case "social-links":
			return widget.data.length === 0;
		case "sens":
			return (
				typeof widget.data.motionSens !== "number" &&
				typeof widget.data.stickSens !== "number"
			);
		case "peak-xp-unverified":
		case "timezone":
		case "favorite-stage":
		case "tier-list":
		case "countdown":
			return false;
		default:
			return !widget.data;
	}
}

function BigValue(props: {
	value: number | string;
	unit?: string;
	footer?: string;
}) {
	return (
		<div class={styles.peakValue}>
			<div class={styles.widgetValueMain}>
				{props.value} {props.unit ? props.unit : null}
			</div>
			{props.footer ? (
				<div class={styles.widgetValueFooter}>{props.footer}</div>
			) : null}
		</div>
	);
}

function Memberships(props: {
	memberships: Array<{
		id: number;
		url: string;
		name: string;
		logoUrl: string | null;
		roleDisplayName: string | null;
	}>;
}) {
	return (
		<div class={styles.memberships}>
			<For each={props.memberships} keyed={(membership) => membership.id}>
				{(membership) => (
					<a href={membership().url} class={styles.membership}>
						{membership().logoUrl ? (
							<img
								alt=""
								src={smallImageUrl(membership().logoUrl!)}
								width={42}
								height={42}
								class="rounded-full"
							/>
						) : null}
						<div class={styles.membershipInfo}>
							<div class={styles.membershipName}>{membership().name}</div>
							{membership().roleDisplayName ? (
								<div class={styles.membershipRole}>
									{membership().roleDisplayName}
								</div>
							) : null}
						</div>
					</a>
				)}
			</For>
		</div>
	);
}

function HighlightedResults(props: {
	results: Extract<LoadedWidget, { id: "highlighted-results" }>["data"];
}) {
	return (
		<div class={styles.highlightedResults}>
			<For each={props.results}>
				{(result) => (
					<div class={styles.result}>
						<div class={styles.resultPlacement}>
							<Placement placement={result.placement} size={28} />
						</div>
						<div class={styles.resultInfo}>
							<div class={styles.resultName}>
								{result.eventId ? (
									<a
										href={calendarEventPage(result.eventId)}
										class="text-main-forced"
									>
										{result.eventName}
									</a>
								) : null}
								{result.tournamentId ? (
									<div class={styles.tournamentName}>
										{result.logoUrl ? (
											<img
												src={smallImageUrl(result.logoUrl)}
												alt=""
												width={18}
												height={18}
												class="rounded-full"
											/>
										) : null}
										<a
											href={tournamentBracketsPage({
												tournamentId: result.tournamentId,
											})}
											class="text-main-forced"
										>
											{result.eventName}
										</a>
									</div>
								) : null}
							</div>
							<LocaleTime
								date={result.startsAt}
								options={{
									day: "numeric",
									month: "numeric",
									year: "numeric",
								}}
								class={styles.resultDate}
							/>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function Videos(props: {
	videos: Extract<LoadedWidget, { id: "videos" }>["data"];
}) {
	return (
		<div class={styles.videos}>
			<For each={props.videos}>
				{(video) => <VodListing vod={video} showUser={false} />}
			</For>
		</div>
	);
}

function Top500Weapons(props: {
	weaponIds: MainWeaponId[];
	count?: number;
	total?: number;
}) {
	const isComplete = () =>
		typeof props.count === "number" &&
		typeof props.total === "number" &&
		props.count === props.total;

	return (
		<div>
			<div class={styles.weaponGrid}>
				<For each={props.weaponIds}>
					{(weaponId) => <WeaponImage weaponSplId={weaponId} variant="badge" />}
				</For>
			</div>
			{typeof props.count === "number" && typeof props.total === "number" ? (
				<div
					class={[
						styles.weaponCount,
						{ [styles.weaponCountComplete]: isComplete() },
					]}
				>
					{props.count} / {props.total}
				</div>
			) : null}
		</div>
	);
}

function LFGPosts(props: {
	posts: Extract<LoadedWidget, { id: "lfg-posts" }>["data"];
}) {
	const { t } = useTranslation(["lfg"]);

	return (
		<div class={styles.lfgPosts}>
			<For each={props.posts}>
				{(post) => (
					<a
						href={`${lfgSearchParams.href(LFG_PAGE, { post: post.id })}#${post.id}`}
						class={styles.lfgPost}
					>
						{t(`lfg:types.${post.type}`)}
					</a>
				)}
			</For>
		</div>
	);
}

function XRankPeaks(props: {
	peaks: Extract<LoadedWidget, { id: "x-rank-peaks" }>["data"];
}) {
	return (
		<div class={styles.xRankPeaks}>
			<For each={props.peaks}>
				{(peak) => (
					<div class={styles.xRankPeakMode}>
						<div class={styles.xRankPeakModeIconWrapper}>
							<Image
								path={modeImageUrl(peak.mode as ModeShort)}
								alt=""
								width={24}
								height={24}
							/>
							<div class={styles.xRankPeakDivision}>
								<DivisionImage
									region={peak.region}
									alt={peak.region === "WEST" ? "Tentatek" : "Takoroka"}
									size={12}
								/>
							</div>
						</div>
						<div>
							{peak.rank} / {peak.power.toFixed(1)}
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function TimezoneWidget(props: { timezone: string }) {
	const currentTime = useAutoRerender("second");

	return (
		<div class="stack sm items-center">
			<LocaleTime
				date={currentTime()}
				options={{
					timeZone: props.timezone,
					hour: "numeric",
					minute: "2-digit",
					second: "2-digit",
				}}
				class={styles.widgetValueMain}
			/>
			<LocaleTime
				date={currentTime()}
				options={{
					timeZone: props.timezone,
					weekday: "short",
					day: "numeric",
					month: "numeric",
				}}
				class={styles.widgetValueFooter}
			/>
		</div>
	);
}

function FavoriteStageWidget(props: { stageId: StageId }) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div class="stack sm items-center">
			<StageImage stageId={props.stageId} width={225} class="rounded" />
			<div class={styles.widgetValueFooter}>
				{t(`game-misc:STAGE_${props.stageId}`)}
			</div>
		</div>
	);
}

function PlacementResults(props: {
	placements: Array<{ placement: number; count: number }>;
	footer?: string;
}) {
	return (
		<div class={styles.placementResultsContainer}>
			<div class={styles.placementResults}>
				<For each={props.placements}>
					{(placement) => (
						<div class={styles.placementResult}>
							<Placement placement={placement.placement} />
							<span>×{placement.count}</span>
						</div>
					)}
				</For>
			</div>
			{props.footer ? (
				<div class={styles.widgetValueFooter}>{props.footer}</div>
			) : null}
		</div>
	);
}

function Builds(props: {
	builds: Extract<LoadedWidget, { id: "builds" }>["data"];
}) {
	return (
		<div class={styles.builds}>
			<For each={props.builds}>
				{(build) => <BuildCard build={build} canEdit={false} />}
			</For>
		</div>
	);
}

function WeaponPool(props: {
	weapons: Array<{
		weaponSplId: MainWeaponId;
		isFavorite: number;
		isTenStar: number;
	}>;
}) {
	return (
		<div class="stack horizontal sm justify-center flex-wrap">
			<For each={props.weapons}>
				{(weapon, i) => (
					<div class={styles.weapon}>
						<WeaponImage
							testId={`${weapon.weaponSplId}-${i() + 1}`}
							weapon={weapon}
							width={38}
							height={38}
						/>
					</div>
				)}
			</For>
		</div>
	);
}

function CustomKits(props: {
	kits: Extract<LoadedWidget, { id: "custom-kits" }>["data"];
}) {
	const { t } = useTranslation(["weapons"]);

	return (
		<div class={styles.customKits}>
			<For each={props.kits}>
				{(kit) => (
					<div class={styles.customKit}>
						<div class={styles.customKitWeapon}>
							<WeaponImage
								weaponSplId={kit.weaponSplId}
								variant="build"
								size={28}
							/>
						</div>
						<div class={styles.customKitName}>
							{t(`weapons:MAIN_${kit.weaponSplId}`)}
						</div>
						<div class={styles.customKitParts}>
							<div class={styles.customKitPart}>
								<SubWeaponImage subWeaponId={kit.subWeaponId} size={20} />
							</div>
							<div class={styles.customKitPart}>
								<SpecialWeaponImage
									specialWeaponId={kit.specialWeaponId}
									size={20}
								/>
							</div>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function PeakXpWeapon(props: {
	weaponSplId: MainWeaponId;
	peakXp: number;
	leaderboardPosition: number | null;
}) {
	return (
		<div class={styles.peakValue}>
			<div class="stack horizontal sm items-center justify-center mb-2">
				<WeaponImage
					weaponSplId={props.weaponSplId}
					variant="badge"
					size={48}
				/>
			</div>
			<div class={styles.widgetValueMain}>{props.peakXp} XP</div>
			{props.leaderboardPosition ? (
				<div class={styles.widgetValueFooter}>#{props.leaderboardPosition}</div>
			) : null}
		</div>
	);
}

function SensWidget(props: {
	data: Extract<LoadedWidget, { id: "sens" }>["data"];
}) {
	const { t } = useTranslation(["user"]);

	return (
		<div class="stack md items-center">
			<img
				src={controllerImageUrl(props.data.controller)}
				alt={t(`user:controllers.${props.data.controller}`)}
				height={50}
			/>
			<div class="stack xs items-center">
				<div class="stack horizontal md">
					<div class="stack xs items-center">
						<div class="text-xs text-lighter">{t("user:motionSens")}</div>
						<div class={styles.widgetValueMain}>
							{typeof props.data.motionSens === "number"
								? rawSensToString(props.data.motionSens)
								: "-"}
						</div>
					</div>
					<div class="stack xs items-center">
						<div class="text-xs text-lighter">{t("user:stickSens")}</div>
						<div class={styles.widgetValueMain}>
							{typeof props.data.stickSens === "number"
								? rawSensToString(props.data.stickSens)
								: "-"}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

function ArtWidget(props: {
	arts: Extract<LoadedWidget, { id: "art" }>["data"];
}) {
	return (
		<div class={styles.artGrid}>
			<For each={props.arts}>
				{(art) => (
					<img
						alt=""
						src={smallImageFileName(art.url)}
						loading="lazy"
						class={styles.artThumbnail}
					/>
				)}
			</For>
		</div>
	);
}

function CommissionsWidget(props: {
	data: NonNullable<Extract<LoadedWidget, { id: "commissions" }>["data"]>;
}) {
	const { t } = useTranslation(["user"]);

	const isOpen = () => props.data.commissionsOpen === 1;

	return (
		<div class="stack sm items-center">
			<div class={styles.widgetValueMain}>
				{isOpen() ? t("user:commissions.open") : t("user:commissions.closed")}
			</div>
			{props.data.commissionText ? (
				<div class={styles.commissionText}>{props.data.commissionText}</div>
			) : null}
		</div>
	);
}

const urlToLinkType = (url: string) => {
	if (url.includes("twitch.tv")) {
		return "twitch";
	}
	if (url.includes("youtube.com")) {
		return "youtube";
	}
	if (url.includes("bsky.app")) {
		return "bsky";
	}
	return null;
};

function UrlIcon(props: { url: string }) {
	const type = () => urlToLinkType(props.url);

	return (
		<>
			{type() === "twitch" ? (
				<TwitchIcon />
			) : type() === "youtube" ? (
				<YouTubeIcon />
			) : type() === "bsky" ? (
				<BskyIcon />
			) : (
				<LinkIcon />
			)}
		</>
	);
}

const SOCIAL_PLATFORM_FALLBACK_NAMES = {
	twitch: "Twitch",
	youtube: "YouTube",
	bsky: "Bluesky",
	discord: "Discord",
} as const;

type SocialPlatform = keyof typeof SOCIAL_PLATFORM_FALLBACK_NAMES;

function PlatformIcon(props: { platform: SocialPlatform }) {
	return (
		<>
			{props.platform === "twitch" ? (
				<TwitchIcon />
			) : props.platform === "youtube" ? (
				<YouTubeIcon />
			) : props.platform === "bsky" ? (
				<BskyIcon />
			) : (
				<DiscordIcon />
			)}
		</>
	);
}

function SocialLinksWidget(props: {
	data: Extract<LoadedWidget, { id: "social-links" }>["data"];
}) {
	return (
		<div class={styles.socialLinksList}>
			<For each={props.data}>
				{(link) => (
					<>
						{link.type === "text" ? (
							<CopySocialLinkButton value={link.name}>
								<SocialLinkContent platform={link.platform} name={link.name} />
							</CopySocialLinkButton>
						) : (
							<a
								href={link.url}
								target="_blank"
								rel="noreferrer"
								class={styles.linkRow}
							>
								<SocialLinkContent platform={link.platform} name={link.name} />
								<SquareArrowOutUpRight class={styles.socialLinkActionIcon} />
							</a>
						)}
					</>
				)}
			</For>
		</div>
	);
}

function SocialLinkContent(props: {
	platform: SocialPlatform;
	name: string | null;
}) {
	return (
		<>
			<div
				class={[
					styles.socialLinkIconContainer,
					styles.socialLinkIconCircle,
					styles[props.platform],
				]}
			>
				<PlatformIcon platform={props.platform} />
			</div>
			<span class={styles.socialLinkName}>
				{props.name ?? SOCIAL_PLATFORM_FALLBACK_NAMES[props.platform]}
			</span>
		</>
	);
}

function CopySocialLinkButton(props: { value: string; children: JSX.Element }) {
	const { t } = useTranslation(["common"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<button
			type="button"
			class={styles.linkRow}
			onClick={() => copyToClipboard(props.value)}
			title={t("common:actions.copyToClipboard")}
		>
			{props.children}
			{copySuccess() ? (
				<Check
					class={`${styles.socialLinkActionIcon} ${styles.socialLinkActionIconSuccess}`}
				/>
			) : (
				<Clipboard class={styles.socialLinkActionIcon} />
			)}
		</button>
	);
}

function LinksWidget(props: { links: string[] }) {
	return (
		<div class={styles.socialLinks}>
			<For each={props.links}>
				{(url) => (
					<a
						href={url}
						target="_blank"
						rel="noreferrer"
						class={styles.socialLink}
					>
						<div
							class={[
								styles.socialLinkIconContainer,
								{
									[styles.twitch]: urlToLinkType(url) === "twitch",
									[styles.youtube]: urlToLinkType(url) === "youtube",
									[styles.bsky]: urlToLinkType(url) === "bsky",
								},
							]}
						>
							<UrlIcon url={url} />
						</div>
						{url}
					</a>
				)}
			</For>
		</div>
	);
}

function TierListWidget(props: { searchParams: string }) {
	const { t } = useTranslation(["user"]);
	const fullUrl = () => `/tier-list-maker?${props.searchParams}`;
	const title = () =>
		tierListMakerSearchParams.parse(new URL(fullUrl(), "https://sendou.ink"))
			.title;

	return (
		<div class={styles.socialLinks}>
			<a href={fullUrl()} class={styles.socialLink}>
				<div class={styles.socialLinkIconContainer}>
					<Image path={navIconUrl("tier-list-maker")} alt="" width={24} />
				</div>
				{title() ? title() : t("user:widget.tier-list.untitled")}
			</a>
		</div>
	);
}

const FRIENDS_PER_PAGE = 6;
const FRIENDS_PER_PAGE_MOBILE = 3;

function FriendsWidget(props: {
	friends: Extract<LoadedWidget, { id: "friends" }>["data"];
}) {
	const mainContentWidth = useMainContentWidth();
	const pageSize = () =>
		mainContentWidth() > 0 && mainContentWidth() < 720
			? FRIENDS_PER_PAGE_MOBILE
			: FRIENDS_PER_PAGE;

	const pagination = usePagination({
		items: () => props.friends,
		pageSize,
		scrollToTop: false,
	});

	return (
		<div class={styles.friendsList}>
			<For each={pagination.itemsToDisplay()}>
				{(friend) => (
					<UserLink user={friend} class={styles.linkRow}>
						<span class="truncate">{friend.username}</span>
					</UserLink>
				)}
			</For>
			{!pagination.everythingVisible() ? (
				<div class="mt-4">
					<Pagination
						compact
						currentPage={pagination.currentPage()}
						pagesCount={pagination.pagesCount()}
						nextPage={pagination.nextPage}
						previousPage={pagination.previousPage}
						setPage={pagination.setPage}
					/>
				</div>
			) : null}
		</div>
	);
}

function GameBadgesDisplay(props: {
	badgeIds: string[];
	names: Record<string, string>;
}) {
	return (
		<div class={styles.gameBadgeGrid}>
			<For each={props.badgeIds}>
				{(id) => (
					<SendouPopover
						trigger={
							<SendouButton variant="minimal" class={styles.gameBadgeButton}>
								<img
									src={gameBadgeUrl(id)}
									alt={props.names[id]}
									class={styles.gameBadgeImage}
									loading="lazy"
								/>
							</SendouButton>
						}
					>
						{props.names[id]}
					</SendouPopover>
				)}
			</For>
		</div>
	);
}

function MapModePreferencesWidget(props: {
	rows: Extract<LoadedWidget, { id: "map-mode-preferences" }>["data"];
}) {
	return (
		<div class={styles.mapModePreferences}>
			<For each={props.rows}>
				{(row) => (
					<div class="stack sm">
						<Divider>
							<ModeImage mode={row.mode} size={32} />
						</Divider>
						<div class={styles.mapModePreferenceStages}>
							<For each={row.stages}>
								{(stageId) => (
									<StageImage stageId={stageId} width={80} class="rounded-sm" />
								)}
							</For>
						</div>
					</div>
				)}
			</For>
		</div>
	);
}

function LiveStreamWidget(props: {
	streamer: NonNullable<Extract<LoadedWidget, { id: "live-stream" }>["data"]>;
}) {
	const { t } = useTranslation(["user"]);
	const mostViewed = () => props.streamer.streams[0];

	return (
		<div class={styles.liveStream}>
			<a
				href={LiveStream.url(mostViewed())}
				target="_blank"
				rel="noreferrer"
				class={styles.liveStreamThumbnailLink}
			>
				<img
					src={LiveStream.thumbnailSrc(mostViewed())}
					alt=""
					class={styles.liveStreamThumbnail}
					loading="lazy"
				/>
			</a>
			<div class={styles.liveStreamInfo}>
				<span class={styles.liveBadge}>
					{t("user:widget.live-stream.live")}
				</span>
				<span>
					{t("user:widget.live-stream.viewers", {
						count: props.streamer.viewerCount,
					})}
				</span>
				{props.streamer.streams.length > 1 ? (
					<StreamWatchLinks
						streams={props.streamer.streams}
						class={styles.liveStreamLinks}
					/>
				) : (
					<a
						href={LiveStream.url(mostViewed())}
						target="_blank"
						rel="noreferrer"
						class={[styles.liveStreamName, "truncate"]}
					>
						<StreamPlatformIcon
							platform={mostViewed().platform}
							class={styles.liveStreamPlatformIcon}
						/>
						{mostViewed().account}
					</a>
				)}
			</div>
		</div>
	);
}

const COUNTDOWN_UNITS_FAR = ["days", "hours", "minutes"] as const;
const COUNTDOWN_UNITS_NEAR = ["hours", "minutes", "seconds"] as const;

/** Comes out of the JSON column as an ISO string even though the settings type says `Date`. */
function CountdownWidget(props: { title: string; date: Date | string }) {
	const { t } = useTranslation(["user"]);
	const now = useAutoRerender("second");
	const target = () => new Date(props.date);
	const remaining = () => Countdown.remainingUntil(now(), target());

	return (
		<div class="stack sm items-center">
			{props.title ? (
				<div class={styles.countdownTitle}>{props.title}</div>
			) : null}
			{remaining() ? (
				<div class={styles.countdown}>
					<For
						each={
							remaining()!.days > 0 ? COUNTDOWN_UNITS_FAR : COUNTDOWN_UNITS_NEAR
						}
					>
						{(unit) => (
							<div class={styles.countdownPart}>
								<div class={styles.widgetValueMain}>{remaining()?.[unit]}</div>
								<div class={styles.widgetValueFooter}>
									{t(`user:widget.countdown.${unit}` as const)}
								</div>
							</div>
						)}
					</For>
				</div>
			) : (
				<LocaleTime
					date={target()}
					options={{ day: "numeric", month: "numeric", year: "numeric" }}
					class={styles.widgetValueMain}
				/>
			)}
		</div>
	);
}
