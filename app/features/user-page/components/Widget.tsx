import clsx from "clsx";
import {
	Check,
	Clipboard,
	Link2 as LinkIcon,
	SquareArrowOutUpRight,
} from "lucide-react";
import * as React from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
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
import type { GameBadgeId } from "~/modules/in-game-lists/game-badge-ids";
import type {
	MainWeaponId,
	ModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import { logger } from "~/utils/logger";
import type { SerializeFrom } from "~/utils/remix";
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
import * as Countdown from "../core/widgets/countdown";
import type { LoadedWidget } from "../core/widgets/types";
import styles from "./Widget.module.css";

// lazy so the markdown parser and WebGL trophy renderer only load for the few profiles showing them
const Markdown = React.lazy(() =>
	import("~/components/Markdown").then((module) => ({
		default: module.Markdown,
	})),
);
const TrophyDisplay = React.lazy(() =>
	import("~/features/trophies/components/TrophyDisplay").then((module) => ({
		default: module.TrophyDisplay,
	})),
);

export function Widget({
	widget,
	user,
}: {
	widget: SerializeFrom<() => LoadedWidget>;
	user: Pick<Tables["User"], "id" | "customUrl">;
}) {
	const { t } = useTranslation(["user", "badges", "team", "org", "lfg"]);
	const { formatter: patronStartedAtFormatter } = useDateTimeFormat({
		day: "numeric",
		month: "numeric",
		year: "numeric",
	});

	const content = () => {
		switch (widget.id) {
			case "bio":
				return widget.data.bio ? <article>{widget.data.bio}</article> : null;
			case "bio-md":
				return widget.data.bio ? (
					<article className={styles.markdown}>
						<React.Suspense fallback={null}>
							<Markdown>{widget.data.bio}</Markdown>
						</React.Suspense>
					</article>
				) : null;
			case "trophies-owned":
				return widget.data.length === 0 ? null : (
					<React.Suspense fallback={null}>
						<TrophyDisplay trophies={widget.data} ownerUserId={user.id} />
					</React.Suspense>
				);
			case "trophies-authored":
				return widget.data.length === 0 ? null : (
					<React.Suspense fallback={null}>
						<TrophyDisplay trophies={widget.data} />
					</React.Suspense>
				);
			case "badges-owned":
				return widget.data.length === 0 ? null : (
					<BadgeDisplay badges={widget.data} key={`badges-owned-${user.id}`} />
				);
			case "badges-authored":
				return widget.data.length === 0 ? null : (
					<BadgeDisplay
						badges={widget.data}
						key={`badges-authored-${user.id}`}
					/>
				);
			case "badges-managed":
				return widget.data.length === 0 ? null : (
					<BadgeDisplay
						badges={widget.data}
						key={`badges-managed-${user.id}`}
					/>
				);
			case "teams":
				return widget.data.length === 0 ? null : (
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
				return widget.data.length === 0 ? null : (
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
						footer={widget.data.seasons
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
				return widget.data.length === 0 ? null : (
					<HighlightedResults results={widget.data} />
				);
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
			case "patron-since":
				if (!widget.data) return null;
				return (
					<BigValue
						value={patronStartedAtFormatter.format(widget.data) ?? ""}
					/>
				);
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
				return widget.data.length === 0 ? null : (
					<Videos videos={widget.data} />
				);
			case "lfg-posts":
				return widget.data.length === 0 ? null : (
					<LFGPosts posts={widget.data} />
				);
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
				return widget.data.length === 0 ? null : (
					<XRankPeaks peaks={widget.data} />
				);
			case "builds":
				return widget.data.length === 0 ? null : (
					<Builds builds={widget.data} />
				);
			case "weapon-pool":
				return widget.data.length === 0 ? null : (
					<WeaponPool weapons={widget.data} />
				);
			case "custom-kits":
				return widget.data.length === 0 ? null : (
					<CustomKits kits={widget.data} />
				);
			case "sens":
				return typeof widget.data.motionSens !== "number" &&
					typeof widget.data.stickSens !== "number" ? null : (
					<SensWidget data={widget.data} />
				);
			case "art":
				return widget.data.length === 0 ? null : (
					<ArtWidget arts={widget.data} />
				);
			case "commissions":
				return <CommissionsWidget data={widget.data} />;
			case "social-links":
				return <SocialLinksWidget data={widget.data} />;
			case "links":
				return widget.data.length === 0 ? null : (
					<LinksWidget links={widget.data} />
				);
			case "tier-list":
				return <TierListWidget searchParams={widget.data.searchParams} />;
			case "game-badges":
			case "game-badges-small":
				return widget.data.length === 0 ? null : (
					<GameBadgesDisplay badgeIds={widget.data} />
				);
			case "friends":
				return widget.data.length === 0 ? null : (
					<FriendsWidget friends={widget.data} />
				);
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
				return widget.data.length === 0 ? null : (
					<MapModePreferencesWidget rows={widget.data} />
				);
			case "live-stream":
				if (!widget.data) return null;
				return <LiveStreamWidget streamer={widget.data} />;
			case "countdown":
				return (
					<CountdownWidget title={widget.data.title} date={widget.data.date} />
				);
			case "markdown":
				return widget.data.content ? (
					<article className={styles.markdown}>
						<React.Suspense fallback={null}>
							<Markdown>{widget.data.content}</Markdown>
						</React.Suspense>
					</article>
				) : null;
			default:
				assertUnreachable(widget);
		}
	};

	const widgetLink = (() => {
		switch (widget.id) {
			case "videos":
				return userVodsPage(user);
			case "x-rank-peaks":
				return widget.data.length > 0
					? topSearchPlayerPage(widget.data[0].playerId)
					: null;
			case "highlighted-results":
				return userResultsPage(user);
			case "placement-results":
				return userResultsPage(user);
			case "builds":
				return userBuildsPage(user);
			case "peak-xp-weapon":
				return widget.data
					? `${LEADERBOARDS_PAGE}?type=XP-WEAPON-${widget.data.weaponSplId}`
					: null;
			case "art":
				return widget.data.length > 0 ? userArtPage(user) : null;
			default:
				return null;
		}
	})();

	const renderedContent = content();

	if (!renderedContent) return null;

	return (
		<div className={styles.widget} data-testid={`widget-${widget.id}`}>
			<div className={styles.header}>
				<h2 className={styles.headerText}>{t(`user:widget.${widget.id}`)}</h2>
				{widgetLink ? (
					<Link to={widgetLink} className={styles.headerLink}>
						{t("user:widget.link.all")}
					</Link>
				) : null}
			</div>
			<div className={styles.content}>{renderedContent}</div>
		</div>
	);
}

function BigValue({
	value,
	unit,
	footer,
}: {
	value: number | string;
	unit?: string;
	footer?: string;
}) {
	return (
		<div className={styles.peakValue}>
			<div className={styles.widgetValueMain}>
				{value} {unit ? unit : null}
			</div>
			{footer ? <div className={styles.widgetValueFooter}>{footer}</div> : null}
		</div>
	);
}

function Memberships({
	memberships,
}: {
	memberships: Array<{
		id: number;
		url: string;
		name: string;
		logoUrl: string | null;
		roleDisplayName: string | null;
	}>;
}) {
	return (
		<div className={styles.memberships}>
			{memberships.map((membership) => (
				<Link
					key={membership.id}
					to={membership.url}
					className={styles.membership}
				>
					{membership.logoUrl ? (
						<img
							alt=""
							src={smallImageUrl(membership.logoUrl)}
							width={42}
							height={42}
							className="rounded-full"
						/>
					) : null}
					<div className={styles.membershipInfo}>
						<div className={styles.membershipName}>{membership.name}</div>
						{membership.roleDisplayName ? (
							<div className={styles.membershipRole}>
								{membership.roleDisplayName}
							</div>
						) : null}
					</div>
				</Link>
			))}
		</div>
	);
}

function HighlightedResults({
	results,
}: {
	results: Extract<LoadedWidget, { id: "highlighted-results" }>["data"];
}) {
	return (
		<div className={styles.highlightedResults}>
			{results.map((result, i) => (
				<div key={i} className={styles.result}>
					<div className={styles.resultPlacement}>
						<Placement placement={result.placement} size={28} />
					</div>
					<div className={styles.resultInfo}>
						<div className={styles.resultName}>
							{result.eventId ? (
								<Link
									to={calendarEventPage(result.eventId)}
									className="text-main-forced"
								>
									{result.eventName}
								</Link>
							) : null}
							{result.tournamentId ? (
								<div className={styles.tournamentName}>
									{result.logoUrl ? (
										<img
											src={smallImageUrl(result.logoUrl)}
											alt=""
											width={18}
											height={18}
											className="rounded-full"
										/>
									) : null}
									<Link
										to={tournamentBracketsPage({
											tournamentId: result.tournamentId,
										})}
										className="text-main-forced"
									>
										{result.eventName}
									</Link>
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
							className={styles.resultDate}
						/>
					</div>
				</div>
			))}
		</div>
	);
}

function Videos({
	videos,
}: {
	videos: Extract<LoadedWidget, { id: "videos" }>["data"];
}) {
	return (
		<div className={styles.videos}>
			{videos.map((video) => (
				<VodListing key={video.id} vod={video} showUser={false} />
			))}
		</div>
	);
}

function Top500Weapons({
	weaponIds,
	count,
	total,
}: {
	weaponIds: MainWeaponId[];
	count?: number;
	total?: number;
}) {
	const isComplete =
		typeof count === "number" && typeof total === "number" && count === total;

	return (
		<div>
			<div className={styles.weaponGrid}>
				{weaponIds.map((weaponId) => (
					<WeaponImage key={weaponId} weaponSplId={weaponId} variant="badge" />
				))}
			</div>
			{typeof count === "number" && typeof total === "number" ? (
				<div
					className={clsx(styles.weaponCount, {
						[styles.weaponCountComplete]: isComplete,
					})}
				>
					{count} / {total}
				</div>
			) : null}
		</div>
	);
}

function LFGPosts({
	posts,
}: {
	posts: Extract<LoadedWidget, { id: "lfg-posts" }>["data"];
}) {
	const { t } = useTranslation(["lfg"]);

	return (
		<div className={styles.lfgPosts}>
			{posts.map((post) => (
				<Link
					key={post.id}
					to={`${lfgSearchParams.href(LFG_PAGE, { post: post.id })}#${post.id}`}
					className={styles.lfgPost}
				>
					{t(`lfg:types.${post.type}`)}
				</Link>
			))}
		</div>
	);
}

function XRankPeaks({
	peaks,
}: {
	peaks: Extract<LoadedWidget, { id: "x-rank-peaks" }>["data"];
}) {
	return (
		<div className={styles.xRankPeaks}>
			{peaks.map((peak) => (
				<div key={peak.mode} className={styles.xRankPeakMode}>
					<div className={styles.xRankPeakModeIconWrapper}>
						<Image
							path={modeImageUrl(peak.mode as ModeShort)}
							alt=""
							width={24}
							height={24}
						/>
						<div className={styles.xRankPeakDivision}>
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
			))}
		</div>
	);
}

function TimezoneWidget({ timezone }: { timezone: string }) {
	const currentTime = useAutoRerender("second");

	try {
		return (
			<div className="stack sm items-center">
				<LocaleTime
					date={currentTime}
					options={{
						timeZone: timezone,
						hour: "numeric",
						minute: "2-digit",
						second: "2-digit",
					}}
					className={styles.widgetValueMain}
				/>
				<LocaleTime
					date={currentTime}
					options={{
						timeZone: timezone,
						weekday: "short",
						day: "numeric",
						month: "numeric",
					}}
					className={styles.widgetValueFooter}
				/>
			</div>
		);
	} catch {
		logger.warn(`Failed to parse timezone: ${timezone}`);
		return null;
	}
}

function FavoriteStageWidget({ stageId }: { stageId: StageId }) {
	const { t } = useTranslation(["game-misc"]);

	return (
		<div className="stack sm items-center">
			<StageImage stageId={stageId} width={225} className="rounded" />
			<div className={styles.widgetValueFooter}>
				{t(`game-misc:STAGE_${stageId}`)}
			</div>
		</div>
	);
}

function PlacementResults({
	placements,
	footer,
}: {
	placements: Array<{ placement: number; count: number }>;
	footer?: string;
}) {
	return (
		<div className={styles.placementResultsContainer}>
			<div className={styles.placementResults}>
				{placements.map(({ placement, count }) => {
					return (
						<div key={placement} className={styles.placementResult}>
							<Placement placement={placement} />
							<span>×{count}</span>
						</div>
					);
				})}
			</div>
			{footer ? <div className={styles.widgetValueFooter}>{footer}</div> : null}
		</div>
	);
}

function Builds({
	builds,
}: {
	builds: Extract<LoadedWidget, { id: "builds" }>["data"];
}) {
	return (
		<div className={styles.builds}>
			{builds.map((build) => (
				<BuildCard key={build.id} build={build} canEdit={false} />
			))}
		</div>
	);
}

function WeaponPool({
	weapons,
}: {
	weapons: Array<{
		weaponSplId: MainWeaponId;
		isFavorite: number;
		isTenStar: number;
	}>;
}) {
	return (
		<div className="stack horizontal sm justify-center flex-wrap">
			{weapons.map((weapon, i) => {
				return (
					<div key={weapon.weaponSplId} className={styles.weapon}>
						<WeaponImage
							testId={`${weapon.weaponSplId}-${i + 1}`}
							weapon={weapon}
							width={38}
							height={38}
						/>
					</div>
				);
			})}
		</div>
	);
}

function CustomKits({
	kits,
}: {
	kits: Extract<LoadedWidget, { id: "custom-kits" }>["data"];
}) {
	const { t } = useTranslation(["weapons"]);

	return (
		<div className={styles.customKits}>
			{kits.map((kit, i) => (
				<div key={i} className={styles.customKit}>
					<div className={styles.customKitWeapon}>
						<WeaponImage
							weaponSplId={kit.weaponSplId}
							variant="build"
							size={28}
						/>
					</div>
					<div className={styles.customKitName}>
						{t(`weapons:MAIN_${kit.weaponSplId}`)}
					</div>
					<div className={styles.customKitParts}>
						<div className={styles.customKitPart}>
							<SubWeaponImage subWeaponId={kit.subWeaponId} size={20} />
						</div>
						<div className={styles.customKitPart}>
							<SpecialWeaponImage
								specialWeaponId={kit.specialWeaponId}
								size={20}
							/>
						</div>
					</div>
				</div>
			))}
		</div>
	);
}

function PeakXpWeapon({
	weaponSplId,
	peakXp,
	leaderboardPosition,
}: {
	weaponSplId: MainWeaponId;
	peakXp: number;
	leaderboardPosition: number | null;
}) {
	return (
		<div className={styles.peakValue}>
			<div className="stack horizontal sm items-center justify-center mb-2">
				<WeaponImage weaponSplId={weaponSplId} variant="badge" size={48} />
			</div>
			<div className={styles.widgetValueMain}>{peakXp} XP</div>
			{leaderboardPosition ? (
				<div className={styles.widgetValueFooter}>#{leaderboardPosition}</div>
			) : null}
		</div>
	);
}

function SensWidget({
	data,
}: {
	data: Extract<LoadedWidget, { id: "sens" }>["data"];
}) {
	const { t } = useTranslation(["user"]);

	return (
		<div className="stack md items-center">
			<img
				src={controllerImageUrl(data.controller)}
				alt={t(`user:controllers.${data.controller}`)}
				height={50}
			/>
			<div className="stack xs items-center">
				<div className="stack horizontal md">
					<div className="stack xs items-center">
						<div className="text-xs text-lighter">{t("user:motionSens")}</div>
						<div className={styles.widgetValueMain}>
							{typeof data.motionSens === "number"
								? rawSensToString(data.motionSens)
								: "-"}
						</div>
					</div>
					<div className="stack xs items-center">
						<div className="text-xs text-lighter">{t("user:stickSens")}</div>
						<div className={styles.widgetValueMain}>
							{typeof data.stickSens === "number"
								? rawSensToString(data.stickSens)
								: "-"}
						</div>
					</div>
				</div>
			</div>
		</div>
	);
}

function ArtWidget({
	arts,
}: {
	arts: Extract<LoadedWidget, { id: "art" }>["data"];
}) {
	return (
		<div className={styles.artGrid}>
			{arts.map((art) => (
				<img
					key={art.id}
					alt=""
					src={smallImageFileName(art.url)}
					loading="lazy"
					className={styles.artThumbnail}
				/>
			))}
		</div>
	);
}

function CommissionsWidget({
	data,
}: {
	data: Extract<LoadedWidget, { id: "commissions" }>["data"];
}) {
	const { t } = useTranslation(["user"]);

	if (!data) return null;

	const isOpen = data.commissionsOpen === 1;

	return (
		<div className="stack sm items-center">
			<div className={styles.widgetValueMain}>
				{isOpen ? t("user:commissions.open") : t("user:commissions.closed")}
			</div>
			{data.commissionText ? (
				<div className={styles.commissionText}>{data.commissionText}</div>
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

const urlToIcon = (url: string) => {
	const type = urlToLinkType(url);
	if (type === "twitch") {
		return <TwitchIcon />;
	}
	if (type === "youtube") {
		return <YouTubeIcon />;
	}
	if (type === "bsky") {
		return <BskyIcon />;
	}
	return <LinkIcon />;
};

const SOCIAL_PLATFORM_FALLBACK_NAMES = {
	twitch: "Twitch",
	youtube: "YouTube",
	bsky: "Bluesky",
	discord: "Discord",
} as const;

const platformToIcon = (
	platform: "twitch" | "youtube" | "bsky" | "discord",
) => {
	switch (platform) {
		case "twitch":
			return <TwitchIcon />;
		case "youtube":
			return <YouTubeIcon />;
		case "bsky":
			return <BskyIcon />;
		case "discord":
			return <DiscordIcon />;
	}
};

function SocialLinksWidget({
	data,
}: {
	data: Extract<LoadedWidget, { id: "social-links" }>["data"];
}) {
	if (data.length === 0) return null;

	return (
		<div className={styles.socialLinksList}>
			{data.map((link) => {
				const content = (
					<>
						<div
							className={clsx(
								styles.socialLinkIconContainer,
								styles.socialLinkIconCircle,
								styles[link.platform],
							)}
						>
							{platformToIcon(link.platform)}
						</div>
						<span className={styles.socialLinkName}>
							{link.name ?? SOCIAL_PLATFORM_FALLBACK_NAMES[link.platform]}
						</span>
					</>
				);

				if (link.type === "text") {
					return (
						<CopySocialLinkButton key={link.platform} value={link.name}>
							{content}
						</CopySocialLinkButton>
					);
				}

				return (
					<a
						key={link.platform}
						href={link.url}
						target="_blank"
						rel="noreferrer"
						className={styles.linkRow}
					>
						{content}
						<SquareArrowOutUpRight className={styles.socialLinkActionIcon} />
					</a>
				);
			})}
		</div>
	);
}

function CopySocialLinkButton({
	value,
	children,
}: {
	value: string;
	children: React.ReactNode;
}) {
	const { t } = useTranslation(["common"]);
	const { copyToClipboard, copySuccess } = useCopyToClipboard();

	return (
		<button
			type="button"
			className={styles.linkRow}
			onClick={() => copyToClipboard(value)}
			title={t("common:actions.copyToClipboard")}
		>
			{children}
			{copySuccess ? (
				<Check
					className={clsx(
						styles.socialLinkActionIcon,
						styles.socialLinkActionIconSuccess,
					)}
				/>
			) : (
				<Clipboard className={styles.socialLinkActionIcon} />
			)}
		</button>
	);
}

function LinksWidget({ links }: { links: string[] }) {
	return (
		<div className={styles.socialLinks}>
			{links.map((url, i) => {
				const type = urlToLinkType(url);
				return (
					<a
						key={i}
						href={url}
						target="_blank"
						rel="noreferrer"
						className={styles.socialLink}
					>
						<div
							className={clsx(styles.socialLinkIconContainer, {
								[styles.twitch]: type === "twitch",
								[styles.youtube]: type === "youtube",
								[styles.bsky]: type === "bsky",
							})}
						>
							{urlToIcon(url)}
						</div>
						{url}
					</a>
				);
			})}
		</div>
	);
}

function TierListWidget({ searchParams }: { searchParams: string }) {
	const fullUrl = `/tier-list-maker?${searchParams}`;
	const { title } = tierListMakerSearchParams.parse(
		new URL(fullUrl, "https://sendou.ink"),
	);
	const { t } = useTranslation(["user"]);

	return (
		<div className={styles.socialLinks}>
			<Link to={fullUrl} className={styles.socialLink}>
				<div className={styles.socialLinkIconContainer}>
					<Image path={navIconUrl("tier-list-maker")} alt="" width={24} />
				</div>
				{title ? title : t("user:widget.tier-list.untitled")}
			</Link>
		</div>
	);
}

const FRIENDS_PER_PAGE = 6;
const FRIENDS_PER_PAGE_MOBILE = 3;

function FriendsWidget({
	friends,
}: {
	friends: Extract<LoadedWidget, { id: "friends" }>["data"];
}) {
	const mainContentWidth = useMainContentWidth();
	const pageSize =
		mainContentWidth > 0 && mainContentWidth < 720
			? FRIENDS_PER_PAGE_MOBILE
			: FRIENDS_PER_PAGE;

	const {
		itemsToDisplay,
		currentPage,
		pagesCount,
		nextPage,
		previousPage,
		setPage,
		everythingVisible,
	} = usePagination({
		items: friends,
		pageSize,
		scrollToTop: false,
	});

	return (
		<div className={styles.friendsList}>
			{itemsToDisplay.map((friend) => (
				<UserLink key={friend.id} user={friend} className={styles.linkRow}>
					<span className="truncate">{friend.username}</span>
				</UserLink>
			))}
			{!everythingVisible ? (
				<div className="mt-4">
					<Pagination
						compact
						currentPage={currentPage}
						pagesCount={pagesCount}
						nextPage={nextPage}
						previousPage={previousPage}
						setPage={setPage}
					/>
				</div>
			) : null}
		</div>
	);
}

function GameBadgesDisplay({ badgeIds }: { badgeIds: string[] }) {
	const { t } = useTranslation(["game-badges"]);

	return (
		<div className={styles.gameBadgeGrid}>
			{badgeIds.map((id) => {
				const badgeId = id as GameBadgeId;
				return (
					<SendouPopover
						key={id}
						trigger={
							<SendouButton
								variant="minimal"
								className={styles.gameBadgeButton}
							>
								<img
									src={gameBadgeUrl(id)}
									alt={t(`game-badges:${badgeId}`)}
									className={styles.gameBadgeImage}
									loading="lazy"
								/>
							</SendouButton>
						}
					>
						{t(`game-badges:${badgeId}`)}
					</SendouPopover>
				);
			})}
		</div>
	);
}

function MapModePreferencesWidget({
	rows,
}: {
	rows: Extract<LoadedWidget, { id: "map-mode-preferences" }>["data"];
}) {
	return (
		<div className={styles.mapModePreferences}>
			{rows.map((row) => (
				<div key={row.mode} className="stack sm">
					<Divider>
						<ModeImage mode={row.mode} size={32} />
					</Divider>
					<div className={styles.mapModePreferenceStages}>
						{row.stages.map((stageId) => (
							<StageImage
								key={stageId}
								stageId={stageId}
								width={80}
								className="rounded-sm"
							/>
						))}
					</div>
				</div>
			))}
		</div>
	);
}

function LiveStreamWidget({
	streamer,
}: {
	streamer: NonNullable<Extract<LoadedWidget, { id: "live-stream" }>["data"]>;
}) {
	const { t } = useTranslation(["user"]);
	const mostViewed = streamer.streams[0];

	return (
		<div className={styles.liveStream}>
			<a
				href={LiveStream.url(mostViewed)}
				target="_blank"
				rel="noreferrer"
				className={styles.liveStreamThumbnailLink}
			>
				<img
					src={LiveStream.thumbnailSrc(mostViewed)}
					alt=""
					className={styles.liveStreamThumbnail}
					loading="lazy"
				/>
			</a>
			<div className={styles.liveStreamInfo}>
				<span className={styles.liveBadge}>
					{t("user:widget.live-stream.live")}
				</span>
				<span>
					{t("user:widget.live-stream.viewers", {
						count: streamer.viewerCount,
					})}
				</span>
				{streamer.streams.length > 1 ? (
					<StreamWatchLinks
						streams={streamer.streams}
						className={styles.liveStreamLinks}
					/>
				) : (
					<a
						href={LiveStream.url(mostViewed)}
						target="_blank"
						rel="noreferrer"
						className={clsx(styles.liveStreamName, "truncate")}
					>
						<StreamPlatformIcon
							platform={mostViewed.platform}
							className={styles.liveStreamPlatformIcon}
						/>
						{mostViewed.account}
					</a>
				)}
			</div>
		</div>
	);
}

const COUNTDOWN_UNITS_FAR = ["days", "hours", "minutes"] as const;
const COUNTDOWN_UNITS_NEAR = ["hours", "minutes", "seconds"] as const;

/** Comes out of the JSON column as an ISO string even though the settings type says `Date`. */
function CountdownWidget({
	title,
	date,
}: {
	title: string;
	date: Date | string;
}) {
	const { t } = useTranslation(["user"]);
	const now = useAutoRerender("second");
	const target = new Date(date);
	const remaining = Countdown.remainingUntil(now, target);

	return (
		<div className="stack sm items-center">
			{title ? <div className={styles.countdownTitle}>{title}</div> : null}
			{remaining ? (
				<div className={styles.countdown}>
					{(remaining.days > 0
						? COUNTDOWN_UNITS_FAR
						: COUNTDOWN_UNITS_NEAR
					).map((unit) => (
						<div key={unit} className={styles.countdownPart}>
							<div className={styles.widgetValueMain}>{remaining[unit]}</div>
							<div className={styles.widgetValueFooter}>
								{t(`user:widget.countdown.${unit}` as const)}
							</div>
						</div>
					))}
				</div>
			) : (
				<LocaleTime
					date={target}
					options={{ day: "numeric", month: "numeric", year: "numeric" }}
					className={styles.widgetValueMain}
				/>
			)}
		</div>
	);
}
