import slugify from "slugify";
import { Config } from "~/config";
import type { Tables } from "~/db/tables";
import type { Preference } from "~/db/tables-json";
import type { AuthErrorCode } from "~/features/auth/core/errors";
import type { AvatarAccessoryId } from "~/features/avatar-accessory/core/AvatarAccessory";
import type {
	StageBackgroundStyle,
	StageWaterLevel,
} from "~/features/map-planner/plans-types";
import type { TierName } from "~/features/mmr/mmr-constants";
import type {
	AbilityWithUnknown,
	BrandId,
	GearType,
	MainWeaponId,
	ModeShort,
	ModeShortWithSpecial,
	SpecialWeaponId,
	StageId,
	SubWeaponId,
} from "~/modules/in-game-lists/types";
import type { weaponCategories } from "~/modules/in-game-lists/weapon-ids";
import { IS_E2E_TEST_RUN } from "./e2e";

/** Root of the S3 bucket holding user submitted images and self-hosted Discord avatars. */
export const USER_SUBMITTED_IMAGE_ROOT =
	(process.env.NODE_ENV === "development" && !Config.prodMode) ||
	IS_E2E_TEST_RUN ||
	process.env.NODE_ENV === "test"
		? "http://127.0.0.1:9000/sendou"
		: "https://sendou.nyc3.cdn.digitaloceanspaces.com";

/** Full URL of an image in the user submitted image storage by its file name. */
const userSubmittedImageUrl = (fileName: string) =>
	`${USER_SUBMITTED_IMAGE_ROOT}/${fileName}`;

/** Whether a path stays on this site when redirected to (so it is safe to use as a `returnTo` target). */
export function isSameSitePath(value: string) {
	// a second slash or backslash makes it a protocol-relative URL to another host
	if (!/^\/(?![\\/])/.test(value)) return false;
	// browsers drop tabs and line breaks ("/\t/evil.com" is "//evil.com"), headers reject non-ASCII
	return /^[\x21-\x7E]*$/.test(value);
}

/** File name of an image's downscaled copy, stored next to it (art thumbnails, avatars). */
export function smallImageFileName(fileName: string) {
	const lastDotIndex = fileName.lastIndexOf(".");
	if (lastDotIndex === -1) return fileName;

	const withoutExtension = fileName.slice(0, lastDotIndex);
	const extension = fileName.slice(lastDotIndex + 1);

	return `${withoutExtension}-small.${extension}`;
}

/**
 * URL of the downscaled copy of a user submitted logo or avatar, for displays of 44px or smaller.
 * Any other URL (static assets, already small copies) is returned unchanged.
 */
export function smallImageUrl(url: string) {
	const root = `${USER_SUBMITTED_IMAGE_ROOT}/`;
	if (!url.startsWith(root)) return url;

	const fileName = url.slice(root.length);
	if (!fileName.includes(".") || /-small\.\w+$/.test(fileName)) return url;

	return userSubmittedImageUrl(smallImageFileName(fileName));
}

/** URL of a user's avatar by its file name (`CommonUser["avatar"]`). */
export const avatarUrl = (avatar: string, size: "lg" | "sm") =>
	userSubmittedImageUrl(size === "sm" ? smallImageFileName(avatar) : avatar);

export const SENDOU_INK_BASE_URL = "https://sendou.ink";

export const DOCS_SITE_URL = "https://docs.sendou.ink";

export const BADGES_DOC_LINK = `${DOCS_SITE_URL}/guides/badges/`;
export const API_DOC_LINK = `${DOCS_SITE_URL}/api/`;
export const CREATING_TOURNAMENT_DOC_LINK = `${DOCS_SITE_URL}/guides/tournament-creation/`;
export const BANNING_POLICY_DOC_LINK = `${DOCS_SITE_URL}/guides/banning-policy/`;
export const BROADCAST_OVERLAYS_DOC_LINK = `${DOCS_SITE_URL}/guides/broadcast-overlays/`;
export const SCANNER_DOC_LINK = `${DOCS_SITE_URL}/guides/scanner/`;

export const PLUS_SERVER_DISCORD_URL = "https://discord.gg/FW4dKrY";
export const SENDOU_INK_DISCORD_URL = "https://discord.gg/sendou";
export const SENDOU_INK_PATREON_URL = "https://patreon.com/sendou";
export const NINTENDO_COMMUNITY_TOURNAMENTS_GUIDELINES_URL =
	"https://en-americas-support.nintendo.com/app/answers/detail/a_id/63454";
export const PATREON_HOW_TO_CONNECT_DISCORD_URL =
	"https://support.patreon.com/hc/en-us/articles/212052266-How-do-I-connect-Discord-to-Patreon-Patron-";
export const SENDOU_INK_GITHUB_URL = "https://github.com/sendou-ink/sendou.ink";
export const GITHUB_CONTRIBUTORS_URL =
	"https://github.com/sendou-ink/sendou.ink/graphs/contributors";
export const ipLabsMaps = (pool: string) =>
	`https://maps.iplabs.ink/?3&pool=${pool}`;
export const SPLATOON_3_INK = "https://splatoon3.ink/";
/** Opens the replay in the Nintendo Switch app's Splatoon 3 service (SplatNet 3). */
export const nintendoReplayUrl = (replayCode: string) =>
	`https://s.nintendo.com/av5ja-lp1/znca/game/4834290508791808?p=${encodeURIComponent(`/replay?code=${replayCode}`)}`;
export const openStreetMapUrl = ({
	latitude,
	longitude,
}: {
	latitude: number;
	longitude: number;
}) =>
	`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
export const RHODESMAS_FREESOUND_PROFILE_URL =
	"https://freesound.org/people/rhodesmas/";
export const SPR_INFO_URL =
	"https://web.archive.org/web/20250513034545/https://www.pgstats.com/articles/introducing-spr-and-uf";
export const SPLATOON3_INK_SCHEDULES_URL =
	"https://splatoon3.ink/data/schedules.json";
export const PICOCAD2_WEB_VIEWER_URL =
	"https://picocad2-web-viewer.hfcred.workers.dev/";

export const bskyUrl = (accountName: string) =>
	`https://bsky.app/profile/${accountName}`;
export const twitchUrl = (accountName: string) =>
	`https://twitch.tv/${accountName}`;
export const youtubeUrl = (channelId: string) =>
	`https://youtube.com/channel/${channelId}`;
export const youtubeThumbnailUrl = (
	videoId: string,
	variant: "mqdefault" | "hqdefault" | "hqdefault_live",
) => `https://i.ytimg.com/vi/${videoId}/${variant}.jpg`;

export const LOG_IN_URL = "/auth";
/** Longest page path remembered over the log in, longer ones would not fit its cookie. */
export const LOG_IN_RETURN_TO_MAX_LENGTH = 1000;
export const LOG_OUT_URL = "/auth/logout";
export const DISCORD_REFRESH_URL = "/auth/refresh";
export const AVATAR_ACCESSORY_URL = "/avatar-accessory";
export const AVATAR_ACCESSORY_DOWNLOAD_URL = "/avatar-accessory/download";
export const ADMIN_PAGE = "/admin";
export const API_PAGE = "/api";
export const ARTICLES_MAIN_PAGE = "/a";
export const FAQ_PAGE = "/faq";
export const HELPDESK_PAGE = "/helpdesk";
export const WELCOME_PAGE = "/welcome";
export const SUPPORT_PAGE = "/support";
export const CONTRIBUTIONS_PAGE = "/contributions";
export const TRANSLATE_PAGE = "/translate";
export const BADGES_PAGE = "/badges";
export const TROPHIES_PAGE = "/trophies";
export const NEW_TROPHY_PAGE = "/trophies/new";
export const BUILDS_PAGE = "/builds";
export const TEAM_SEARCH_PAGE = "/t";
export const NEW_TEAM_PAGE = "/t/new";
export const CALENDAR_PAGE = "/calendar";
export const CALENDAR_NEW_PAGE = "/calendar/new";
export const CALENDAR_VENUE_SEARCH_ROUTE = "/calendar/venue-search";
export const LAN_MAP_PAGE = "/calendar/lan-map";
export const TOURNAMENT_NEW_PAGE = "/calendar/new?tournament=true";
export const ORGANIZATION_NEW_PAGE = "/org/new";
export const STOP_IMPERSONATING_URL = "/auth/impersonate/stop";
export const PLANNER_URL = "/plans";
export const MAPS_URL = "/maps";
export const TIER_LIST_MAKER_URL = "/tier-list-maker";
export const ANALYZER_URL = "/analyzer";
export const COMP_ANALYZER_URL = "/comp-analyzer";
export const OBJECT_DAMAGE_CALCULATOR_URL = "/object-damage-calculator";
export const SCANNER_PAGE = "/scanner";
export const VODS_PAGE = "/vods";
export const ART_PAGE = "/art";
export const XSEARCH_PAGE = "/xsearch";
export const ASSOCIATIONS_PAGE = "/associations";
export const LEADERBOARDS_PAGE = "/leaderboards";
export const LINKS_PAGE = "/links";
export const SENDOUQ_PAGE = "/q";
export const SENDOUQ_RULES_PAGE = "/q/rules";
export const SENDOUQ_INFO_PAGE = "/q/info";
export const MATCH_PROFILE_PAGE = "/settings?tab=match-profile";
export const SENDOUQ_PREPARING_PAGE = "/q/preparing";
export const SENDOUQ_LOOKING_PAGE = "/q/looking";
export const SENDOUQ_READY_PAGE = "/q/ready";
export const SENDOUQ_LOOKING_PREVIEW_PAGE = "/q/looking?preview=true";
export const SENDOUQ_STREAMS_PAGE = "/q/streams";
export const TIERS_PAGE = "/tiers";
export const SUSPENDED_PAGE = "/suspended";
export const LFG_PAGE = "/lfg";
export const EVENTS_PAGE = "/events";
export const FRIENDS_PAGE = "/friends";
export const SETTINGS_PAGE = "/settings";
export const LUTI_PAGE = "/luti";
export const PLUS_VOTING_PAGE = "/plus/voting";
export const PLUS_VOTING_RESULTS_PAGE = "/plus/voting/results";
export const PLUS_SUGGESTIONS_PAGE = "/plus/suggestions";

const STATIC_ASSETS_URL = Config.staticAssetsUrl;

export const BLANK_IMAGE_URL = `${STATIC_ASSETS_URL}/img/blank.gif`;
export const avatarAccessoryImageUrl = (id: AvatarAccessoryId) =>
	`${STATIC_ASSETS_URL}/img/avatar-accessories/${id.toLowerCase().replaceAll("_", "-")}.avif`;

/** Pages with an OG image of their own (named after the nav item), rendered by `/admin/og-images`. */
export const OG_IMAGE_PAGES = [
	"settings",
	"sendouq",
	"analyzer",
	"comp-analyzer",
	"builds",
	"object-damage-calculator",
	"leaderboards",
	"scrims",
	"lfg",
	"plans",
	"trophies",
	"calendar",
	"plus",
	"xsearch",
	"articles",
	"vods",
	"art",
	"tier-list-maker",
	"links",
	"maps",
	"lobbies",
] as const;

export type OgImagePage = (typeof OG_IMAGE_PAGES)[number];

/** Icons that can stand in for a page or a feature, e.g. next to a changelog entry. */
export const NAV_ICONS = [
	...OG_IMAGE_PAGES,
	"medal",
	"t",
	"u",
	"associations",
	"badges",
	"luti",
	"scanner",
] as const;

export type NavIcon = (typeof NAV_ICONS)[number];

/** Preview image shown when a page is shared on Discord, Bluesky etc. */
export const ogImageUrl = (page: OgImagePage | "default") =>
	`${STATIC_ASSETS_URL}/img/og/${page}.png`;

/** Preview image of the front page, also used by pages without one of their own. */
export const DEFAULT_OG_IMAGE = ogImageUrl("default");

export const ERROR_GIRL_IMAGE_PATH = `${STATIC_ASSETS_URL}/img/layout/error-girl`;
export const SENDOU_LOVE_EMOJI_PATH = `${STATIC_ASSETS_URL}/img/layout/sendou_love`;
export const FIRST_PLACEMENT_ICON_PATH = `${STATIC_ASSETS_URL}/svg/placements/first.svg`;
export const SECOND_PLACEMENT_ICON_PATH = `${STATIC_ASSETS_URL}/svg/placements/second.svg`;
export const THIRD_PLACEMENT_ICON_PATH = `${STATIC_ASSETS_URL}/svg/placements/third.svg`;
export const WELCOME_HERO_IMAGE_PATH = `${STATIC_ASSETS_URL}/img/welcome-hero.webp`;

export const APP_ICON_URL = `${STATIC_ASSETS_URL}/img/app-icon.png`;
export const pwaSplashScreenImageUrl = (fileName: string) =>
	`${STATIC_ASSETS_URL}/img/splash-screens/${fileName}`;

export const soundPath = (fileName: string) =>
	`${STATIC_ASSETS_URL}/sounds/${fileName}.wav`;
export const chatStickerUrl = (stickerId: string) =>
	`${STATIC_ASSETS_URL}/img/chat-stickers/${stickerId}.gif`;
/** URL of a supporter's custom chat sticker or emote by its file name. */
export const customChatImageUrl = (fileName: string) =>
	userSubmittedImageUrl(fileName);

export const GET_FRIENDS_FOR_ADDING_ROUTE = "/friends-for-adding";
export const PATRONS_LIST_ROUTE = "/patrons-list";

export const LAYOUT_DATA_ROUTE = "/api/layout";
export const NOTIFICATIONS_URL = "/notifications";
export const NOTIFICATIONS_MARK_AS_SEEN_ROUTE = "/notifications/seen";
export const PRESENCE_ACTIVITY_ROUTE = "/presence/activity";
export const PRESENCE_CHOICE_ROUTE = "/presence/choice";
export const NOTIFICATIONS_SUBSCRIBE_ROUTE = "/notifications/subscribe";
export const NOTIFICATIONS_DATA_ROUTE = "/api/notifications";
export const STATUS_DATA_ROUTE = "/api/status";

export const CHAT_ROOMS_DATA_ROUTE = "/api/chat/rooms";
export const chatRoomDataRoute = (roomId: number) =>
	`${CHAT_ROOMS_DATA_ROUTE}/${roomId}`;
export const chatRoomMessagesRoute = (roomId: number) =>
	`${chatRoomDataRoute(roomId)}/messages`;
export const chatRoomReadRoute = (roomId: number) =>
	`${chatRoomDataRoute(roomId)}/read`;
export const chatRoomMentionsSeenRoute = (roomId: number) =>
	`${chatRoomDataRoute(roomId)}/mentions/seen`;

export const voiceRoomDataRoute = (roomId: number) =>
	`/api/voice/rooms/${roomId}`;
export const VOICE_TELEMETRY_ROUTE = "/api/voice/telemetry";

export const userCardPage = (userId: number) => `/user-card/${userId}`;

export const userCardFriendshipPage = (userId: number) =>
	`/user-card/${userId}/friendship`;

export const userCardNotePage = (userId: number) => `/user-card/${userId}/note`;

export const userReportPage = (userId: number) => `/user-report/${userId}`;

export const trophyPage = (trophyId: number) => `${TROPHIES_PAGE}/${trophyId}`;

export const trophyWinsPage = (args: { trophyId: number; userId: number }) =>
	`${TROPHIES_PAGE}/${args.trophyId}/wins/${args.userId}`;

export const trophyPlacementsPage = (args: {
	trophyId: number;
	userId: number;
}) => `${TROPHIES_PAGE}/${args.trophyId}/placements/${args.userId}`;
export const trophyModelPage = (trophyId: number) =>
	`${TROPHIES_PAGE}/${trophyId}/model`;
export const trophyTournamentsPage = (trophyId: number) =>
	`${TROPHIES_PAGE}/${trophyId}/tournaments`;
export const trophyBackfillPage = (args: {
	trophyId: number;
	seriesId: number;
}) => `${TROPHIES_PAGE}/${args.trophyId}/backfill/${args.seriesId}`;

export interface UserLinkArgs {
	id: Tables["User"]["id"];
	customUrl?: Tables["User"]["customUrl"];
}

export const translatePage = (language: string) =>
	`${TRANSLATE_PAGE}/${language}`;
export const sourceFileUrl = (filePath: string) =>
	`${SENDOU_INK_GITHUB_URL}/blob/main/${filePath}`;

export const userPage = (user: UserLinkArgs) =>
	`/u/${user.customUrl ?? user.id}`;
export const userEditProfilePage = (user: UserLinkArgs) =>
	`${userPage(user)}/edit`;
export const userBuildsPage = (user: UserLinkArgs) =>
	`${userPage(user)}/builds`;
export const userResultsPage = (user: UserLinkArgs) =>
	`${userPage(user)}/results`;
export const userVodsPage = (user: UserLinkArgs) => `${userPage(user)}/vods`;
export const userResultsEditHighlightsPage = (user: UserLinkArgs) =>
	`${userResultsPage(user)}/highlights`;
export const userAdminPage = (user: UserLinkArgs) => `${userPage(user)}/admin`;

export const teamPage = (customUrl: string) =>
	`/t/${encodeURIComponent(customUrl)}`;
export const editTeamPage = (customUrl: string) =>
	`${teamPage(customUrl)}/edit`;
export const manageTeamRosterPage = (customUrl: string) =>
	`${teamPage(customUrl)}/roster`;
export const teamSchedulePage = (customUrl: string) =>
	`${teamPage(customUrl)}/schedule`;
export const teamResultsPage = (customUrl: string) =>
	`${teamPage(customUrl)}/results`;

export const authErrorUrl = (errorCode: AuthErrorCode) =>
	`/?authError=${errorCode}`;
export const impersonateUrl = (idToLogInAs: number) =>
	`/auth/impersonate?id=${idToLogInAs}`;
export const badgePage = (badgeId: number) => `${BADGES_PAGE}/${badgeId}`;
export const badgeEditPage = (badgeId: number) => `${badgePage(badgeId)}/edit`;

export const weaponBuildPage = (weaponSlug: string) =>
	`${BUILDS_PAGE}/${weaponSlug}`;
export const weaponBuildStatsPage = (weaponSlug: string) =>
	`${weaponBuildPage(weaponSlug)}/stats`;
export const weaponBuildPopularPage = (weaponSlug: string) =>
	`${weaponBuildPage(weaponSlug)}/popular`;
export const weaponParamsPage = (weaponSlug: string) => `/params/${weaponSlug}`;

export const calendarEventPage = (eventId: number) => `/calendar/${eventId}`;
export const calendarReportWinnersPage = (eventId: number) =>
	`/calendar/${eventId}/report-winners`;
export const tournamentPage = (tournamentId: number) => `/to/${tournamentId}`;
export const tournamentTeamsPage = (tournamentId: number) =>
	`/to/${tournamentId}/teams`;
export const tournamentTeamPage = ({
	tournamentId,
	tournamentTeamId,
}: {
	tournamentId: number;
	tournamentTeamId: number;
}) => `/to/${tournamentId}/teams/${tournamentTeamId}`;
export const tournamentTeamCompsPage = ({
	tournamentId,
	tournamentTeamId,
}: {
	tournamentId: number;
	tournamentTeamId: number;
}) => `${tournamentTeamPage({ tournamentId, tournamentTeamId })}/comps`;
export const tournamentInfoPage = (tournamentId: number) =>
	`/to/${tournamentId}/info`;
export const tournamentRegisterPage = (tournamentId: number) =>
	`/to/${tournamentId}/register`;
export const tournamentRulesPage = (tournamentId: number) =>
	`/to/${tournamentId}/rules`;
export const tournamentAdminPage = (tournamentId: number) =>
	`/to/${tournamentId}/admin`;
export const tournamentStationsDisplayPage = (tournamentId: number) =>
	`/to/${tournamentId}/stations/display`;
export const tournamentAdminRegistrationPage = (tournamentId: number) =>
	`${tournamentAdminPage(tournamentId)}/registration`;
export const tournamentAdminRegistrationEditPage = (
	tournamentId: number,
	tournamentTeamId: number,
) => `${tournamentAdminRegistrationPage(tournamentId)}/${tournamentTeamId}`;
export const tournamentDivisionsPage = (tournamentId: number) =>
	`/to/${tournamentId}/divisions`;
export const tournamentResultsPage = (tournamentId: number) =>
	`/to/${tournamentId}/results`;
export const tournamentMatchesPage = (tournamentId: number) =>
	`/to/${tournamentId}/matches`;
export const tournamentMatchPage = ({
	tournamentId,
	matchId,
}: {
	tournamentId: number;
	matchId: number;
}) => `/to/${tournamentId}/matches/${matchId}`;
export const tournamentSubsPage = (tournamentId: number) => {
	return `/to/${tournamentId}/looking`;
};
export const tournamentStreamsPage = (tournamentId: number) => {
	return `/to/${tournamentId}/streams`;
};

export const sendouQMatchPage = (id: Tables["GroupMatch"]["id"]) => {
	return `${SENDOUQ_PAGE}/match/${id}`;
};

export const scrimsPage = () => {
	return "/scrims";
};

export const scrimPage = (id: number) => {
	return `${scrimsPage()}/${id}`;
};

export const newScrimPostPage = () => {
	return "/scrims/new";
};

export const lobbiesPage = () => {
	return "/lobbies";
};

export const lobbyPage = (id: number) => {
	return `${lobbiesPage()}/${id}`;
};

export const newLobbyPage = () => {
	return "/lobbies/new";
};

export const newAssociationsPage = () => {
	return "/associations/new";
};

export const articlePage = (slug: string) => `${ARTICLES_MAIN_PAGE}/${slug}`;

export const vodVideoPage = (videoId: number) => `${VODS_PAGE}/${videoId}`;

export const badgeUrl = ({
	code,
	extension,
}: {
	code: Tables["Badge"]["code"];
	extension?: "gif";
}) => `${STATIC_ASSETS_URL}/badges/${code}${extension ? `.${extension}` : ""}`;
export const gameBadgeUrl = (id: string) =>
	`${STATIC_ASSETS_URL}/img/badges/${id}.avif`;
export const articlePreviewUrl = (slug: string) =>
	`${STATIC_ASSETS_URL}/img/article-previews/${slug}.png`;

export const navIconUrl = (navItem: string) =>
	`${STATIC_ASSETS_URL}/img/layout/${navItem}`;
export const LOBBIES_ICON_URL = `${navIconUrl("lobbies")}.avif`;
export const SCRIMS_ICON_URL = `${navIconUrl("scrims")}.avif`;
export const gearImageUrl = (gearType: GearType, gearSplId: number) =>
	`${STATIC_ASSETS_URL}/img/gear/${gearType.toLowerCase()}/${gearSplId}`;
export const weaponCategoryUrl = (
	category: (typeof weaponCategories)[number]["name"],
) => `${STATIC_ASSETS_URL}/img/weapon-categories/${category}`;
export const mainWeaponImageUrl = (mainWeaponSplId: MainWeaponId) =>
	`${STATIC_ASSETS_URL}/img/main-weapons/${mainWeaponSplId}`;
export const mainWeaponVariantImageUrl = (
	mainWeaponSplId: MainWeaponId,
	variant: "launched",
) =>
	`${STATIC_ASSETS_URL}/img/main-weapons/variants/${mainWeaponSplId}-${variant}`;
export const outlinedMainWeaponImageUrl = (mainWeaponSplId: MainWeaponId) =>
	`${STATIC_ASSETS_URL}/img/main-weapons-outlined/${mainWeaponSplId}`;
export const outlinedFiveStarMainWeaponImageUrl = (
	mainWeaponSplId: MainWeaponId,
) => `${STATIC_ASSETS_URL}/img/main-weapons-outlined-2/${mainWeaponSplId}`;
export const outlinedTenStarMainWeaponImageUrl = (
	mainWeaponSplId: MainWeaponId,
) => `${STATIC_ASSETS_URL}/img/main-weapons-outlined-3/${mainWeaponSplId}`;
export const subWeaponImageUrl = (subWeaponSplId: SubWeaponId) =>
	`${STATIC_ASSETS_URL}/img/sub-weapons/${subWeaponSplId}`;
export const specialWeaponImageUrl = (
	specialWeaponSplId: SpecialWeaponId,
	variant?: SpecialWeaponImageVariant,
) =>
	`${STATIC_ASSETS_URL}/img/special-weapons/${specialWeaponImagePath(specialWeaponSplId, variant)}`;
/**
 * Teal parts of a sub weapon icon, as an overlay laid on top of the accent
 * colored silhouette. Generated by `scripts/create-ink-detail-images.ts`.
 */
export const subWeaponDetailImageUrl = (subWeaponSplId: SubWeaponId) =>
	`${STATIC_ASSETS_URL}/img/sub-weapons-detail/${subWeaponSplId}`;
/** Special weapon counterpart of {@link subWeaponDetailImageUrl}. */
export const specialWeaponDetailImageUrl = (
	specialWeaponSplId: SpecialWeaponId,
	variant?: SpecialWeaponImageVariant,
) =>
	`${STATIC_ASSETS_URL}/img/special-weapons-detail/${specialWeaponImagePath(specialWeaponSplId, variant)}`;
/** White parts of a sub weapon icon, as a mask so they can be painted separately. */
export const subWeaponHighlightImageUrl = (subWeaponSplId: SubWeaponId) =>
	`${STATIC_ASSETS_URL}/img/sub-weapons-highlight/${subWeaponSplId}`;
/** Special weapon counterpart of {@link subWeaponHighlightImageUrl}. */
export const specialWeaponHighlightImageUrl = (
	specialWeaponSplId: SpecialWeaponId,
	variant?: SpecialWeaponImageVariant,
) =>
	`${STATIC_ASSETS_URL}/img/special-weapons-highlight/${specialWeaponImagePath(specialWeaponSplId, variant)}`;
export type SpecialWeaponImageVariant = "weakpoints";
const specialWeaponImagePath = (
	specialWeaponSplId: SpecialWeaponId,
	variant?: SpecialWeaponImageVariant,
) =>
	variant
		? `variants/${specialWeaponSplId}-${variant}`
		: String(specialWeaponSplId);
export const abilityImageUrl = (ability: AbilityWithUnknown) =>
	`${STATIC_ASSETS_URL}/img/abilities/${ability}`;
export const brandImageUrl = (brand: BrandId) =>
	`${STATIC_ASSETS_URL}/img/brands/${brand}`;
export const modeImageUrl = (mode: ModeShortWithSpecial) =>
	`${STATIC_ASSETS_URL}/img/modes/${mode}`;
export const stageImageUrl = (stageId: StageId) =>
	`${STATIC_ASSETS_URL}/img/stages/${stageId}`;
/** The game's "?" stage tile, for a map not known yet (e.g. a counterpick still to be picked). */
export const UNKNOWN_STAGE_IMAGE_URL = `${STATIC_ASSETS_URL}/img/stages/unknown`;
export const stageVideoUrl = (stageId: StageId) =>
	`${STATIC_ASSETS_URL}/videos/stages/${stageId}.mp4`;
export const stageBannerImageUrl = (stageId: StageId) =>
	`${STATIC_ASSETS_URL}/img/stage-banners/${stageId}.avif`;
export const tierImageUrl = (tier: TierName | "CALCULATING") =>
	`${STATIC_ASSETS_URL}/img/tiers/${tier === "CALCULATING" ? "unranked" : tier.toLowerCase()}`;
export const controllerImageUrl = (controller: string) =>
	`${STATIC_ASSETS_URL}/img/controllers/${controller}.avif`;
export const preferenceEmojiUrl = (preference?: Preference) => {
	const emoji =
		preference === "PREFER"
			? "grin"
			: preference === "AVOID"
				? "unamused"
				: "no-mouth";

	return `${STATIC_ASSETS_URL}/img/emoji/${emoji}.svg`;
};
export const TIER_PLUS_URL = `${STATIC_ASSETS_URL}/img/tiers/plus`;

export const sqHeaderGuyImageUrl = (season: number) =>
	`${STATIC_ASSETS_URL}/img/sq-header/${season}`;

export const stageMinimapImageUrlWithEnding = ({
	stageId,
	mode,
	style,
	waterLevel,
}: {
	stageId: StageId;
	mode: ModeShort;
	style: StageBackgroundStyle;
	waterLevel?: StageWaterLevel;
}) =>
	`${STATIC_ASSETS_URL}/planner-maps/${stageId}-${mode}-${style}${
		waterLevel === "down" ? "-DOWN" : ""
	}.png`;

export function resolveBaseUrl(url: string) {
	return new URL(url).host;
}

export const mySlugify = (name: string) => {
	return slugify(name, {
		lower: true,
		strict: true,
	});
};

export const isCustomUrl = (value: string) => {
	return Number.isNaN(Number(value));
};

export function vodUrl(vod: {
	platform: Tables["TournamentMatchVod"]["platform"];
	platformVideoId: string;
	timestampSeconds: number;
}) {
	switch (vod.platform) {
		case "TWITCH":
			return `https://www.twitch.tv/videos/${vod.platformVideoId}?t=${vod.timestampSeconds}s`;
		case "YOUTUBE":
			return `https://www.youtube.com/watch?v=${vod.platformVideoId}&t=${vod.timestampSeconds}s`;
	}
}
