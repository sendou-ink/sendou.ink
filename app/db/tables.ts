/**
 * The database tables, 1:1 with the {@link DB} interface at the bottom. JSON column payload
 * shapes live either with their feature or, when they have no natural feature home, in
 * `tables-json.ts`; domain constants live in their feature's constants file.
 */

import type {
	ColumnType,
	GeneratedAlways,
	Insertable,
	JSONColumnType,
	Selectable,
} from "kysely";
import type {
	CastAccount,
	CastedMatchesInfo,
	CustomTheme,
	NotificationSubscription,
	PeakXP,
	PreparedMaps,
	Pronouns,
	SeedingSnapshot,
	TournamentAuditLogMetadata,
	TournamentRoundMaps,
	TournamentSettings,
	UserMapModePreferences,
	UserPreferences,
	WeaponPoolEntry,
	WinLossParticipationArray,
} from "~/db/tables-json";
import type {
	ModActionLogMetadata,
	ModActionLogType,
} from "~/features/admin/admin-constants";
import type { ApiTokenType } from "~/features/api/api-types";
import type {
	AvatarAccessoryId,
	Placement as AvatarAccessoryPlacement,
} from "~/features/avatar-accessory/core/AvatarAccessory";
import type {
	BroadcastObsAudio,
	BroadcastSettings,
	BroadcastStoredState,
} from "~/features/broadcast/broadcast-types";
import type { CalendarEventTag } from "~/features/calendar/calendar-types";
import type {
	ChatRoomType,
	SystemMessageType,
} from "~/features/chat/chat-types";
import type {
	FeedFeedbackKind,
	FeedItemType,
} from "~/features/feed/feed-constants";
import type { FeedEventData, FeedEventType } from "~/features/feed/feed-types";
import type {
	HelpdeskCategory,
	HelpdeskOutcome,
	HelpdeskPostFields,
} from "~/features/helpdesk/helpdesk-constants";
import type { LFGType } from "~/features/lfg/lfg-constants";
import type {
	StreamAccount,
	StreamPlatform,
} from "~/features/live-streams/live-streams-constants";
import type {
	LobbyBestOf,
	LobbyLabel,
	LobbyMapSource,
	LobbyParticipantStatus,
	LobbyRolledWeapons,
	LobbyRoomSize,
	LobbySide,
	LobbyWeaponRandomizer,
} from "~/features/lobbies/lobbies-constants";
import type {
	MapNoteVisibilityType,
	MapNoteWeapons,
} from "~/features/map-notes/map-notes-types";
import type { TierName } from "~/features/mmr/mmr-constants";
import type { SkillTeamIdentifier } from "~/features/mmr/mmr-utils";
import type { Notification as NotificationValue } from "~/features/notifications/notifications-types";
import type { PresenceChoice } from "~/features/presence/presence-types";
import type { StoredScannerMatch } from "~/features/scanner-ingest/core/StoredMatches.server";
import type { SplatoonRotationType } from "~/features/splatoon-rotations/splatoon-rotations-constants";
import type {
	MemberRole,
	MemberRoleType,
} from "~/features/team/team-constants";
import type { XRankPlacementRegion } from "~/features/top-search/top-search-types";
import type { TournamentTierNumber } from "~/features/tournament/core/tiering";
import type {
	TOURNAMENT_STAGE_TYPES,
	TournamentAuditLogType,
	TournamentMapPickingStyle,
	TournamentRoundSection,
	TournamentStaffRole,
} from "~/features/tournament/tournament-constants";
import type {
	ParticipantResult,
	Side,
	StageSettings,
} from "~/features/tournament-bracket/core/engine/types";
import type { TournamentOrganizationRole } from "~/features/tournament-organization/tournament-organization-constants";
import type { HideableUserCardStat } from "~/features/user-card/user-card-types";
import type { StoredWidget } from "~/features/user-page/core/widgets/types";
import type { BuildSort } from "~/features/user-page/user-page-constants";
import type { UserReportCategory } from "~/features/user-report/user-report-constants";
import type { videoMatchTypes } from "~/features/vods/vods-constants";
import type {
	VoiceClientErrorKind,
	VoiceFeature,
	VoiceInputMode,
	VoiceLeaveReason,
	VoiceNetworkQualityState,
	VoicePlatform,
} from "~/features/voice/voice-constants";
import type { UnifiedLanguageCode } from "~/modules/i18n/config";
import type {
	Ability,
	BuildAbilitiesTuple,
	MainWeaponId,
	ModeShort,
	ModeWithStage,
	RankedModeShort,
	StageId,
} from "~/modules/in-game-lists/types";
import type { DBTournamentMaplistSource } from "~/modules/tournament-map-list-generator/types";
import type { JSONColumnTypeNullable } from "~/utils/kysely.server";

type Generated<T> =
	T extends ColumnType<infer S, infer I, infer U>
		? ColumnType<S, I | undefined, U>
		: ColumnType<T, T | undefined, T>;

/** In SQLite booleans are presented as 0 (false) and 1 (true) */
export type DBBoolean = 0 | 1;

/** Shape shared by the `AllTeam` table and the `Team` view. See {@link DB} for which to select from. */
interface Team {
	avatarImgId: number | null;
	bannerImgId: number | null;
	bio: string | null;
	createdAt: Generated<number>;
	customUrl: string;
	customTheme: JSONColumnTypeNullable<CustomTheme>;
	/** Soft delete marker. Always `null` when selected via the `Team` view, which filters these rows out. */
	deletedAt: number | null;
	id: GeneratedAlways<number>;
	inviteCode: string;
	name: string;
	bsky: string | null;
	mapModePreferences: JSONColumnTypeNullable<UserMapModePreferences>;
	/** Shown in-game in front of members' names */
	tag: string | null;
}

/**
 * Shape shared by the `AllTeamMember` table and the `TeamMember` &
 * `TeamMemberWithSecondary` views. See {@link DB} for which to select from.
 */
interface TeamMember {
	createdAt: Generated<number>;
	isOwner: Generated<DBBoolean>;
	isManager: Generated<DBBoolean>;
	/** Always `null` when selected via the `TeamMember` or `TeamMemberWithSecondary` views, which filter these rows out. */
	leftAt: number | null;
	role: MemberRole | null;
	customRole: string | null;
	/** If customRole is defined, this classifies how the role should be treated */
	roleType: MemberRoleType | null;
	/** User-defined ordering of members within a team (ascending) */
	order: Generated<number>;
	teamId: number;
	userId: number;
	isMainTeam: Generated<DBBoolean>;
}

/** An earlier membership of a user who left the team and later rejoined it, archived when they rejoin. Their latest membership is the `AllTeamMember` row. */
interface TeamMemberStint {
	id: GeneratedAlways<number>;
	teamId: number;
	userId: number;
	joinedAt: number;
	leftAt: number;
}

interface Art {
	authorId: number;
	createdAt: Generated<number>;
	description: string | null;
	id: GeneratedAlways<number>;
	imgId: number;
	isShowcase: Generated<DBBoolean>;
}

interface ArtTag {
	authorId: number;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	name: string;
}

interface ArtUserMetadata {
	artId: number;
	userId: number;
}

interface TaggedArt {
	artId: number;
	tagId: number;
}

interface Badge {
	id: GeneratedAlways<number>;
	code: string;
	displayName: string;
	hue: number | null;
	/** Who made the badge? If null, a legacy badge. */
	authorId: number | null;
}

interface BadgeManager {
	badgeId: number;
	userId: number;
}

/** Read-only. See {@link DB} for how this view is composed. */
interface BadgeOwner {
	badgeId: number;
	userId: number;
	count: number;
}

interface Trophy {
	id: GeneratedAlways<number>;
	name: string;
	model: string;
	/** Identifies special trophies, null for regular trophies. */
	code: Generated<string | null>;
	organizationId: number | null;
	creatorId: number | null;
	managerId: number | null;
}

interface TrophyOwner {
	trophyId: number;
	userId: number;
	tournamentId: number;
	tier: number | null;
}

interface SpecialTrophyOwner {
	trophyId: number;
	userId: number;
	createdAt: number;
}

interface PendingTrophy {
	id: GeneratedAlways<number>;
	name: string;
	model: string;
	description: string;
	organizationId: number | null;
	submitterUserId: number;
	createdAt: number;
	declineReason: string | null;
	declinedAt: number | null;
	declinedByUserId: number | null;
	acceptedAt: number | null;
	targetTrophyId: number | null;
	managerId: number | null;
	creatorId: number | null;
}

interface PendingTrophyApproval {
	pendingTrophyId: number;
	userId: number;
	createdAt: number;
}

/** Abilities are stored as JSON in `abilities`, `BuildAbilitySum` & `BuildWeaponAbility` denormalize them for computing ability point averages. */
interface Build {
	clothesGearSplId: number | null;
	description: string | null;
	headGearSplId: number | null;
	id: GeneratedAlways<number>;
	isPrivate: Generated<DBBoolean>;
	modes: JSONColumnTypeNullable<ModeShort[]>;
	ownerId: number;
	shoesGearSplId: number | null;
	title: string;
	updatedAt: Generated<number>;
	/** 3x4 ability tuple (head/clothes/shoes × main + 3 subs). */
	abilities: JSONColumnTypeNullable<BuildAbilitiesTuple>;
	/** Serialized ability+AP combo (e.g. `SSU_30,ISS_10`) used to group identical builds for the popular builds view. */
	abilitiesSignature: string | null;
}

export interface BuildWeapon {
	buildId: number;
	weaponSplId: MainWeaponId;
	/** Alt skins collapse to their base weapon (e.g. Hero Shot Replica `45` → Splattershot `40`). Indexed for the builds-by-weapon, popular, and stats queries so they can filter `= ?` against a covering index instead of `IN (alt skins…)`. */
	canonicalWeaponSplId: MainWeaponId;
	/** Mirror of `Build.updatedAt`. Denormalized so the `(canonicalWeaponSplId, sortValue, updatedAt, buildId, ownerId)` covering index serves the builds-by-weapon list. */
	updatedAt: Generated<number>;
	/** Per-weapon sort priority: `plusTier * 2 + (this weapon is top500 ? 0 : 1)` for public builds, NULL for private. */
	sortValue: number | null;
	/** Mirror of `Build.ownerId`. Denormalized so the builds-by-weapon list pages by author off covering indexes. */
	ownerId: number;
	/** Order the build's weapons are shown in, `0` being its main weapon. */
	index: Generated<number>;
}

/** Per-build ability point sums across all gear slots. Used to compute global `findAllAbilityPointAverages`. */
interface BuildAbilitySum {
	buildId: number;
	ability: Ability;
	abilityPoints: number;
}

/** Per-weapon, per-build ability point sums. Used to compute per-weapon `findAllAbilityPointAverages`. One row per canonical weapon × build × ability with non-zero AP. */
interface BuildWeaponAbility {
	canonicalWeaponSplId: MainWeaponId;
	buildId: number;
	ability: Ability;
	abilityPoints: number;
}

interface CalendarEvent {
	authorId: number;
	bracketUrl: string;
	description: string | null;
	discordInviteCode: string | null;
	id: GeneratedAlways<number>;
	discordUrl: GeneratedAlways<string | null>;
	name: string;
	participantCount: number | null;
	tags: JSONColumnTypeNullable<CalendarEventTag[]>;
	hidden: Generated<DBBoolean>;
	tournamentId: number | null;
	organizationId: number | null;
	avatarImgId: number | null;
	trophyId: number | null;
	/** Null for events added before this was saved */
	createdAt: number | null;
}

interface CalendarEventBadge {
	badgeId: number;
	eventId: number;
}

/** A regular calendar event can have many dates, a tournament only one. */
interface CalendarEventDate {
	eventId: number;
	id: GeneratedAlways<number>;
	startsAt: number;
}

/** Where an in-person (LAN) event is held. An event having one is what makes it a LAN. */
interface CalendarEventVenue {
	eventId: number;
	/** E.g. "Hilton Ballroom B" */
	name: string;
	/** Display address from the geocoder */
	address: string;
	/** From the geocoder, e.g. for the "LAN · Austin" chip. Null if it gave none. */
	city: string | null;
	/** ISO 3166-1 alpha-2 */
	countryCode: string;
	latitude: number;
	longitude: number;
	/** IANA timezone, e.g. "America/Chicago" */
	timezone: string;
}

interface CalendarEventResultPlayer {
	name: string | null;
	teamId: number;
	userId: number | null;
}

/** Results of events not hosted on sendou.ink. */
interface CalendarEventResultTeam {
	eventId: number;
	id: GeneratedAlways<number>;
	name: string;
	placement: number;
}

/** A supporter's own chat sticker (`<sticker-<id>>`) or emote (`<emote-<id>>`), one id sequence for both. Soft deleted so old messages still render it. */
interface ChatCustomImage {
	createdAt: Generated<number>;
	/** Soft delete marker: the owner can no longer send it, but the file stays in the bucket. */
	deletedAt: number | null;
	/** Key of the image in the user submitted image bucket, stored as uploaded (animation kept). */
	fileName: string;
	id: GeneratedAlways<number>;
	kind: ChatCustomImageKind;
	/** Set when a moderator removed it: its file is deleted and old messages show a placeholder instead. Implies `deletedAt`. */
	moderatorRemovedAt: number | null;
	/** A sticker's name is shown as its alt text and matched by the `+` sticker picker. An emote's is its `:shortcode:`, unique among the owner's emotes. */
	name: string;
	userId: number;
}

export type ChatCustomImageKind = "STICKER" | "EMOTE";

interface ChatRoom {
	/** Set by a routine ~a month after `expiresAt`; messages are kept but access narrows to staff and tournament organizers. */
	closedAt: number | null;
	createdAt: Generated<number>;
	expiresAt: number;
	id: GeneratedAlways<number>;
	/** The owner's activity has concluded, e.g. the set the room was for was finalized or canceled. Reverted if a tournament match is reopened. */
	inactive: Generated<DBBoolean>;
	type: ChatRoomType;
}

interface ChatMessage {
	/** The sender, or for a system message the actor it describes. `null` only when that account has since been deleted. */
	authorUserId: number | null;
	/** `null` for system messages, whose text is rendered client-side from {@link ChatMessage.type}. */
	contents: string | null;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	/** Client-generated nanoid, unique so a retried send can't double-insert. */
	publicId: string;
	roomId: number;
	/** `null` = a regular user message. */
	type: SystemMessageType | null;
}

interface ChatMessageReadIndicator {
	/** Id of the newest message the user has seen in the room; upserts keep the MAX. */
	lastSeenMessageId: number;
	roomId: number;
	userId: number;
}

/** SendouQ group. A new group is created every time even if the same players rejoin the queue after their match. */
interface Group {
	chatRoomId: number | null;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	inviteCode: string;
	latestActionAt: Generated<number>;
	/** If truthy, group was at least partly made in the matchmaking UI (/q/looking) */
	matchmade: Generated<DBBoolean>;
	status: "PREPARING" | "ACTIVE" | "INACTIVE" | "READY_CHECK";
	teamId: number | null;
	/**
	 * Tier the group held as its match was created, snapshotted because tier thresholds are
	 * percentiles of the season's live distribution and so shift as the season goes on.
	 * `null` until the group gets a match, and for matches made before this was recorded.
	 * The queue shows a live tier instead, so this is only read by the match page.
	 */
	tierName: TierName | null;
	/** Second half of {@link Group.tierName}, meaningless while that is `null`. */
	tierIsPlus: Generated<DBBoolean>;
}

interface GroupLike {
	createdAt: Generated<number>;
	likerGroupId: number;
	targetGroupId: number;
	isRechallenge: Generated<DBBoolean>;
	// TODO: migrate to not null
	/** Member of the liker group who sent the invite. `null` for invites sent before the column existed. */
	createdByUserId: number | null;
}

interface GroupMatch {
	alphaGroupId: number;
	bravoGroupId: number;
	chatRoomId: number | null;
	confirmedAt: number | null;
	confirmedByUserId: number | null;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	cancelRequestedByUserId: number | null;
	cancelAcceptedByUserId: number | null;
	noScreen: Generated<DBBoolean>;
}

/** One team's account of why a SendouQ match was canceled. Staff-only information. */
interface GroupMatchCancelReport {
	id: GeneratedAlways<number>;
	groupMatchId: number;
	groupId: number;
	authorUserId: number;
	reason: string;
	createdAt: Generated<number>;
}

/** Player nominated as a cause of the cancellation in a {@link GroupMatchCancelReport}. */
interface GroupMatchCancelReportPlayer {
	cancelReportId: number;
	userId: number;
}

interface GroupMatchContinueVote {
	id: GeneratedAlways<number>;
	groupId: number;
	userId: number;
	isContinuing: DBBoolean;
	votedAt: Generated<number>;
}

interface GroupMatchMap {
	id: GeneratedAlways<number>;
	index: Generated<number>;
	matchId: number;
	mode: ModeShort;
	reportedAt: number | null;
	reportedByUserId: number | null;
	source: DBTournamentMaplistSource;
	stageId: StageId;
	winnerGroupId: number | null;
}

interface GroupMember {
	/** Member who quick added this one as their friend, `null` if they joined on their own. */
	addedByUserId: number | null;
	createdAt: Generated<number>;
	groupId: number;
	/** When the member last let a {@link GroupReadyCheck} expire without confirming, letting the rest of the group kick them. `null` if they have not. */
	missedReadyCheckAt: number | null;
	note: string | null;
	userId: number;
	/**
	 * Tier the member held as their group's match was created, snapshotted for the same
	 * reason as {@link Group.tierName}. `"CALCULATING"` when they had too few ranked sets
	 * of the season to have a tier yet, `null` when the group never got a match.
	 */
	tierName: TierName | "CALCULATING" | null;
	/** Second half of {@link GroupMember.tierName}, meaningless unless that names a tier. */
	tierIsPlus: Generated<DBBoolean>;
}

/** Both groups' members confirming they are ready to play, before their match is created */
interface GroupReadyCheck {
	alphaGroupId: number;
	bravoGroupId: number;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
}

/** One member confirming they are ready to play in a {@link GroupReadyCheck} */
interface GroupReadyCheckConfirmation {
	createdAt: Generated<number>;
	readyCheckId: number;
	userId: number;
}

/** A group member pointing their own group at another group, without inviting it */
interface GroupSuggestion {
	createdAt: Generated<number>;
	/** Group whose members see the suggestion */
	suggesterGroupId: number;
	targetGroupId: number;
	createdByUserId: number;
}

interface PrivateUserNote {
	authorId: number;
	targetId: number;
	text: string | null;
	sentiment: "POSITIVE" | "NEUTRAL" | "NEGATIVE";
	updatedAt: Generated<number>;
}

/** A map planner plan saved by a user with a text for each tab, shown on the match page when a map of its tabs is played. */
interface MapNote {
	id: GeneratedAlways<number>;
	authorId: number;
	createdAt: Generated<number>;
	/** Who besides the author sees the note. */
	visibility: Generated<MapNoteVisibilityType>;
	/** The team a `"TEAM"` note is shared with, otherwise `null`. A `"TEAM"` note whose team row is gone is seen by its author only. */
	teamId: number | null;
}

/** One tab of a `MapNote`, with the text written for it. */
interface MapNoteTab {
	id: GeneratedAlways<number>;
	noteId: number;
	/** Its place among the note's tabs from 0. */
	position: number;
	stageId: StageId;
	mode: ModeShort;
	/** The weapons of the tab's players, for finding notes by them. */
	weapons: JSONColumnType<MapNoteWeapons>;
	/** The tab's name, `null` for a tab without one. */
	title: string | null;
	/** `null` for a tab saved without a text. */
	text: string | null;
	/** The tab as a plan of its own, `PlanEncoding.encode` text. */
	plan: string;
}

/** A count of something per day, e.g. page views of a route. Gathered in memory and added here every 10 minutes (`DailyCounters.flush`). */
interface DailyCounter {
	/** YYYY-MM-DD, UTC */
	day: string;
	/** What is counted, e.g. `page-views:/u/:identifier` and `page-users:/u/:identifier` (see `pageViewMiddleware`) */
	key: string;
	count: number;
}

/** The users already counted towards a counter of distinct users (`DailyCounter.key`) that day. Deleted once the day is over. */
interface DailyCounterVisitor {
	/** YYYY-MM-DD, UTC */
	day: string;
	key: string;
	/** Hash of the user id salted with the day and a server secret, so it can't be traced back to the user or matched across days */
	visitorHash: string;
}

/** History of user written public texts, kept for moderators to review */
interface ModAuditLog {
	id: GeneratedAlways<number>;
	type: "SENDOUQ_PUBLIC_NOTE";
	/** Author of the text */
	userId: number;
	text: string;
	createdAt: Generated<number>;
}

/** Actions site staff took (bans, mod notes, roles given...), the mod log on `/admin`. */
interface ModActionLog {
	id: GeneratedAlways<number>;
	type: ModActionLogType;
	/** The staff member who took the action. */
	actorUserId: number;
	/** The user the action was taken on, `null` for site wide actions (e.g. refreshing plus tiers). */
	targetUserId: number | null;
	metadata: JSONColumnTypeNullable<ModActionLogMetadata>;
	createdAt: Generated<number>;
}

/** Log-in links generated via the Lohi Discord bot commands. */
interface LogInLink {
	code: string;
	expiresAt: number;
	userId: number;
}

/**
 * A request for help, filed on the site helpdesk (handled by site staff) or a tournament's helpdesk (handled by its organizers).
 * Its status is derived: resolved when `resolvedAt` is set, else assigned when `assignedUserId` is set, else open.
 */
interface HelpdeskPost {
	id: GeneratedAlways<number>;
	authorId: number;
	/** `null` for a post on the site helpdesk. */
	tournamentId: number | null;
	/** The requester's team when the post is about it. */
	tournamentTeamId: number | null;
	category: HelpdeskCategory;
	/** The category's own fields, see the category registry (`helpdesk/core/HelpdeskCategory.ts`). */
	fields: JSONColumnType<HelpdeskPostFields>;
	message: string | null;
	/** Handler who has the post, `null` while it is waiting for one. */
	assignedUserId: number | null;
	resolvedAt: number | null;
	/** Who resolved it: a handler, or the requester for a canceled post. */
	resolvedByUserId: number | null;
	/** How it ended, set together with `resolvedAt`. */
	outcome: HelpdeskOutcome | null;
	/** Handed over to the admin by a staff member. */
	isEscalated: Generated<DBBoolean>;
	/** The thread where the requester talks with the handlers, created with the post. */
	chatRoomId: number | null;
	/** The handlers' own notes on the post, hidden from the requester. Created on the first note. */
	internalChatRoomId: number | null;
	createdAt: Generated<number>;
}

/** An image attached to a helpdesk post. Shown to the post's audience without validation and never in the image validation queue. */
interface HelpdeskPostImage {
	postId: number;
	/** `UnvalidatedUserSubmittedImage` id. */
	imgId: number;
}

/** A user a handler added to a helpdesk post's thread, who reads and writes in it like its requester. */
interface HelpdeskPostParticipant {
	postId: number;
	userId: number;
	createdAt: Generated<number>;
}

interface LFGPost {
	id: GeneratedAlways<number>;
	type: LFGType;
	text: string;
	/** e.g. Europe/Helsinki */
	timezone: string;
	authorId: number;
	teamId: number | null;
	/** User ids of the team's members the post shows, `null` for the whole team. Members who have since left are not shown either way. */
	teamMemberIds: JSONColumnTypeNullable<number[]>;
	plusTierVisibility: number | null;
	languages: JSONColumnTypeNullable<UnifiedLanguageCode[]>;
	updatedAt: Generated<number>;
	createdAt: Generated<number>;
}

/**
 * One of:
 * - a regular calendar event's map pool (`calendarEventId`)
 * - a tournament's map pool, organizer picked or the custom pool of a team picked tournament (`calendarEventId`)
 * - a tournament team's map picks in a team picked tournament (`tournamentTeamId`), the modes and counts live in `Tournament.settings.teamPick`
 */
interface MapPoolMap {
	calendarEventId: number | null;
	mode: ModeShort;
	stageId: StageId;
	tournamentTeamId: number | null;
}

/** Denormalized win/loss counts per user, map and season so they are efficient to fetch. */
interface MapResult {
	losses: number;
	mode: ModeShort;
	season: number;
	stageId: StageId;
	userId: number;
	wins: number;
}

/** Denormalized head-to-head results between two users per season so they are efficient to fetch. */
interface PlayerResult {
	mapLosses: number;
	mapWins: number;
	otherUserId: number;
	ownerUserId: number;
	season: number;
	setLosses: number;
	setWins: number;
	/** Was `otherUserId` on the same team as `ownerUserId` for these results? */
	type: "MATE" | "ENEMY";
}

/** Comments to a suggestion are also stored as suggestions, same as the suggestion itself. */
interface PlusSuggestion {
	authorId: number;
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	month: number;
	suggestedId: number;
	text: string;
	tier: number;
	updatedAt: number | null;
	year: number;
}

/** Result of the latest voting (`PlusVoting.computeFreshPlusTiers`) with players from the leaderboard added, materialized for performance. */
interface PlusTier {
	tier: number;
	userId: number;
}

interface PlusVote {
	authorId: number;
	month: number;
	score: number;
	tier: number;
	/** When the vote stops being secret and starts counting towards the results i.e. the end of the voting range. */
	becomesValidAt: number;
	votedId: number;
	year: number;
}

/** Read-only. See {@link DB} for how this view is composed. */
interface PlusVotingResult {
	votedId: number;
	tier: number;
	score: number;
	month: number;
	year: number;
	wasSuggested: DBBoolean;
}

/** Exactly one of `groupMatchId`, `tournamentMatchId` and `lobbySetId` is set. */
interface ReportedWeapon {
	groupMatchId: number | null;
	tournamentMatchId: number | null;
	lobbySetId: number | null;
	mapIndex: number;
	userId: number;
	weaponSplId: MainWeaponId;
	createdAt: Generated<number>;
	/** the scanner read this weapon was reported from, null when reported by hand */
	ingestedMatchId: number | null;
}

interface IngestedMatch {
	id: GeneratedAlways<number>;
	povUserId: number | null;
	submitterUserId: number | null;
	/** database timestamp (seconds) the match was played at, when known */
	playedAt: number | null;
	/** the match without its timelines, see `StoredMatches.toStored` */
	data: JSONColumnType<StoredScannerMatch>;
	/** Brotli-compressed JSON of the match's `objective` and `playerStatus`; null when neither was read */
	timelines: Uint8Array | null;
	matchHash: string;
	/** server-resolved tournament the match probably belongs to; aids future linking */
	tournamentIdHint: number | null;
	/** server-resolved SendouQ match the match probably belongs to; aids future linking */
	groupMatchIdHint: number | null;
	/** server-resolved lobby set the match probably belongs to; aids future linking */
	lobbySetIdHint: number | null;
	createdAt: Generated<number>;
}

/** Links an ingested match to the game result it describes (exactly one target). */
interface IngestedMatchLink {
	id: GeneratedAlways<number>;
	ingestedMatchId: number;
	tournamentMatchGameResultId: number | null;
	groupMatchMapId: number | null;
	lobbyGameId: number | null;
	createdAt: Generated<number>;
}

interface Skill {
	groupMatchId: number | null;
	id: GeneratedAlways<number>;
	/** Set for team ratings, `null` for the solo ratings identified by `userId` instead. */
	identifier: SkillTeamIdentifier | null;
	matchesCount: number;
	mu: number;
	ordinal: number;
	sigma: number;
	season: number;
	tournamentId: number | null;
	userId: number | null;
	/** Can be null because we did not always save this. */
	createdAt: number | null;
}

interface SkillTeamUser {
	skillId: number;
	userId: number;
}

/** A team that is shown on the team leaderboard but doesn't count for its placements, e.g. because its players want to qualify with another roster. */
interface LeaderboardTeamSkip {
	id: GeneratedAlways<number>;
	season: number;
	/** The team's roster, same as `Skill.identifier`. */
	identifier: SkillTeamIdentifier;
	skippedByUserId: number;
	createdAt: Generated<number>;
}

/** Used for tournament auto-seeding. Calculates off tournament matches same as SP but does not have seasonal resets. */
interface SeedingSkill {
	mu: number;
	ordinal: number;
	sigma: number;
	userId: number;
	type: "RANKED" | "UNRANKED";
}

interface SplatoonPlayer {
	id: GeneratedAlways<number>;
	splId: string;
	userId: number | null;
	/** Players best XP across both divisions. Denormalized for performance. */
	peakXp: JSONColumnTypeNullable<PeakXP>;
}

/** The bracket tables (`TournamentStage`, `TournamentGroup`, `TournamentRound`, `TournamentMatch`) mimic the [brackets-manager.js schema](https://github.com/Drarig29/brackets-manager.js/issues/111#issuecomment-997417423). */
interface Tournament {
	settings: JSONColumnType<TournamentSettings>;
	id: GeneratedAlways<number>;
	mapPickingStyle: TournamentMapPickingStyle;
	/** Maps prepared ahead of time for rounds. Follows settings.bracketProgression order. Null in the spot if not defined yet for that bracket. */
	preparedMaps: JSONColumnTypeNullable<(PreparedMaps | null)[]>;
	castAccounts: JSONColumnTypeNullable<CastAccount[]>;
	castedMatchesInfo: JSONColumnTypeNullable<CastedMatchesInfo>;
	rules: string | null;
	/** Is the tournament finalized meaning all the matches are played and TO has locked it making it read-only */
	isFinalized: Generated<DBBoolean>;
	/** Snapshot of teams and rosters when seeds were last saved. Used to detect NEW teams/players. */
	seedingSnapshot: JSONColumnTypeNullable<SeedingSnapshot>;
	/** Tournament tier based on top teams' skill. 1=X, 2=S+, 3=S, 4=A+, 5=A, 6=B+, 7=B, 8=C+, 9=C */
	tier: TournamentTierNumber | null;
	vodsLastSyncAt: Generated<number | null>;
	/** How many times vods have been synced (automatic process that happens when tournament has concluded). */
	vodsSyncCount: Generated<number>;
}

interface SavedCalendarEvent {
	id: GeneratedAlways<number>;
	userId: number;
	calendarEventId: number;
	createdAt: Generated<number>;
}

/**
 * Tier of one division (= starting bracket) of a tournament, based on the skill of the teams that
 * checked in to it. Tournaments where every team plays the same bracket have one row (bracket idx 0)
 * matching `Tournament.tier`, tournaments with many starting brackets one row per division.
 */
interface TournamentDivisionTier {
	tournamentId: number;
	/** Idx of the starting bracket in `Tournament.settings.bracketProgression`. */
	bracketIdx: number;
	/** Same scale as `Tournament.tier`. 1=X, 2=S+, 3=S, 4=A+, 5=A, 6=B+, 7=B, 8=C+, 9=C */
	tier: TournamentTierNumber;
}

interface TournamentBadgeOwner {
	badgeId: number;
	userId: number;
	/** Which tournament the badge is from, if null was added manually by a badge manager as opposed to once a tournament was finalized. */
	tournamentId: number | null;
	/** How many times this badge was awarded to this user from this source. Tournament rows are always 1; manual grants aggregate repeat awards here. */
	count: Generated<number>;
}

/**
 * A set of participants of a stage that play among themselves: a pool of a round robin or swiss stage,
 * or an elimination bracket whose rounds {@link TournamentRound.section} splits into winners, losers
 * and finals. Every elimination stage has one group for now.
 */
interface TournamentGroup {
	id: GeneratedAlways<number>;
	number: number;
	stageId: number;
}

interface TournamentMatch {
	chatRoomId: number | null;
	groupId: number;
	id: GeneratedAlways<number>;
	number: number;
	opponentOne: JSONColumnTypeNullable<ParticipantResult>;
	opponentTwo: JSONColumnTypeNullable<ParticipantResult>;
	roundId: number;
	stageId: number;
	/** Set when the match becomes playable i.e. its status is "STARTED" */
	startedAt: number | null;
	/** The side that won the set. `null` while the match has no winner. */
	winnerSide: Side | null;
	/** Leagues: the time the teams (or the organizer) agreed the set is played at. */
	scheduledAt: number | null;
	/** Leagues: the organizer set {@link TournamentMatch.scheduledAt}, closing the candidate board for the teams. */
	scheduleSetByOrganizer: Generated<DBBoolean>;
	/**
	 * Splattercolor Screen is banned in the set because one of its players avoids it. Decided when the match starts,
	 * `null` before that. Intended: neither a roster change (a sub joining, a player leaving) nor a setting changed
	 * later changes it.
	 */
	noScreen: DBBoolean | null;
}

/** Leagues: a candidate time one team put on the set's scheduling board. Only exists while open, accepting or rejecting deletes the match's proposals. */
interface TournamentMatchScheduleProposal {
	id: GeneratedAlways<number>;
	matchId: number;
	tournamentTeamId: number;
	authorId: number;
	/** The candidate time. */
	proposedAt: number;
	createdAt: Generated<number>;
}

/** Represents one decision, pick or ban, during tournaments pick/ban (counterpick, ban 2) phase. */
interface TournamentMatchPickBanEvent {
	type: "PICK" | "BAN" | "ROLL" | "MODE_PICK" | "MODE_BAN";
	stageId: StageId | null;
	mode: ModeShort | null;
	matchId: number;
	authorId: number | null;
	number: number;
	/** BAN_2 bans: index of the banned entry in the match's map list. Null for other events and bans made before it was stored. */
	mapListIndex: number | null;
	createdAt: Generated<number>;
}

/** A team asking the tournament's organizers to come to their match. At most one open (`clearedAt` null) per match. */
interface TournamentMatchToRequest {
	id: GeneratedAlways<number>;
	matchId: number;
	/** The team that asked. */
	tournamentTeamId: number;
	requestedByUserId: number;
	createdAt: Generated<number>;
	/** Set when an organizer takes it ("I'm on it" or a chat message), or when the match goes back to waiting for a team. */
	clearedAt: number | null;
	/** The organizer who took it, `null` while open and when the match going back to waiting cleared it. */
	clearedByUserId: number | null;
}

interface TournamentMatchGameResult {
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	/** Whether the game ended in a knockout. `null` if not collected for this bracket. */
	ko: DBBoolean | null;
	matchId: number;
	mode: ModeShort;
	number: number;
	reporterId: number;
	source: DBTournamentMaplistSource;
	stageId: StageId;
	winnerTeamId: number;
}

interface TournamentMatchGameResultParticipant {
	matchGameResultId: number;
	userId: number;
	tournamentTeamId: number;
}

interface TournamentResult {
	isHighlight: Generated<DBBoolean>;
	participantCount: number;
	placement: number;
	tournamentId: number;
	tournamentTeamId: number;
	/** E.g. ["W", "L", null] = won the first set, lost the second, did not play the third. */
	setResults: JSONColumnType<WinLossParticipationArray>;
	userId: number;
	/** Division label for tournaments with multiple starting brackets (e.g., "D1", "D2") */
	div: string | null;
}

/** Groups matches played at the same time (round-robin, swiss) or one round of a bracket (elimination). */
interface TournamentRound {
	groupId: number;
	id: GeneratedAlways<number>;
	/** Restarts from 1 per group, and in an elimination group per {@link TournamentRound.section}. */
	number: number;
	stageId: number;
	/** Part of the elimination group the round belongs to. `null` in round robin and swiss. */
	section: TournamentRoundSection | null;
	maps: JSONColumnType<TournamentRoundMaps>;
	/** Leagues: the round's sets are playable from this time on. Null = playable whenever. */
	isPlayableAt: number | null;
}

/** A stage is an intermediate phase in a tournament. In essence a bracket. */
interface TournamentStage {
	id: GeneratedAlways<number>;
	name: string;
	number: number;
	settings: JSONColumnType<StageSettings>;
	tournamentId: number;
	type: (typeof TOURNAMENT_STAGE_TYPES)[number];
	createdAt: Generated<number>;
}

interface TournamentLFGLike {
	likerTeamId: number;
	targetTeamId: number;
	createdAt: Generated<number>;
}

/** A setup at a LAN tournament's venue where matches are played. */
interface TournamentStation {
	id: GeneratedAlways<number>;
	tournamentId: number;
	/** E.g. "Station 3" */
	name: string;
	/** Where to find it at the venue, e.g. "north corner, by the windows" */
	locationNote: string | null;
	/**
	 * One of the tournament's cast accounts, making this its stream station: its queue is that channel's stream queue
	 * (`TournamentStreamQueueEntry`), never auto-assigned. At most one station per channel.
	 */
	castAccount: JSONColumnTypeNullable<StreamAccount>;
	/** Order of the stations, 0 first. Auto-assignment prefers the lowest free one. */
	position: number;
}

/** A match queued on a station, a match being on at most one station. */
interface TournamentMatchStation {
	matchId: number;
	/** `null` when an organizer moved the match to the Waiting lane: auto-assignment leaves it there. */
	stationId: number | null;
	/** Order in the station's queue, 0 first. */
	position: number;
	/** Put on the station by auto-assignment, not by an organizer. */
	isAutoAssigned: Generated<DBBoolean>;
}

/**
 * A match in the stream queue of one of the tournament's cast channels, a match being in at most one queue. Ordered by
 * `position` within its channel. A pair not played yet (bracket not started) has no `matchId` but the bracket and the
 * two teams it resolves by.
 */
interface TournamentStreamQueueEntry {
	id: GeneratedAlways<number>;
	tournamentId: number;
	platform: StreamPlatform;
	account: string;
	/** Order in the channel's queue, lowest first. */
	position: number;
	/** `null` until the pair is resolved to a match, or once its match was deleted. */
	matchId: number | null;
	bracketIdx: number | null;
	/** Number of the match's round in its bracket, e.g. 2 for swiss round 2. */
	roundNumber: number | null;
	teamOneId: number | null;
	teamTwoId: number | null;
	/** Teams can't start the match until it is released: queued before it was playable. */
	isHeld: Generated<DBBoolean>;
	/** The match the channel is casting now, at most one per channel. */
	isOnStream: Generated<DBBoolean>;
	createdAt: Generated<number>;
}

/** The station a match's teams were last notified of. */
interface TournamentMatchStationNotification {
	matchId: number;
	stationId: number;
}

interface TournamentStaff {
	tournamentId: number;
	userId: number;
	role: TournamentStaffRole;
	/** Null for staff added before this was saved */
	createdAt: number | null;
}

interface TournamentTeam {
	createdAt: Generated<number>;
	id: GeneratedAlways<number>;
	inviteCode: string;
	name: string;
	prefersNotToHost: Generated<DBBoolean>;
	droppedOut: Generated<DBBoolean>;
	seed: number | null;
	/** For formats that have many starting brackets, where should the team start? */
	startingBracketIdx: number | null;
	activeRosterUserIds: JSONColumnTypeNullable<number[]>;
	tournamentId: number;
	/** Optional link to a sendou.ink team, for its avatar & name. */
	teamId: number | null;
	avatarImgId: number | null;
	/** The team is shown on the tournament's LFG page. */
	isLooking: Generated<DBBoolean>;
	/**
	 * Temporary team created automatically when an unregistered user joins the tournament's LFG.
	 * - A registered team joining the LFG reuses itself, only toggling `isLooking`
	 * - When a placeholder team's user registers for the tournament, the placeholder team is deleted and a regular team created
	 * - When two placeholder teams merge the surviving team stops being a placeholder
	 * - When a placeholder team and a registered team merge the registered team survives
	 * - On merge, each member's `isStayAsSub` preference is kept, unless the merged team is full and leaves the queue
	 */
	isPlaceholder: Generated<DBBoolean>;
	lfgNote: string | null;
	chatRoomId: number | null;
	/** A/B division assignment for bipartite round robin brackets. `0` = A, `1` = B, `null` = unassigned. */
	abDivision: number | null;
	/** The team's {@link TournamentTeamHistory} row, created lazily on its first audited event. */
	tournamentTeamHistoryId: number | null;
}

interface TournamentTeamCheckIn {
	checkedInAt: number;
	/** Which bracket checked in for. If missing is check in for the whole event. */
	bracketIdx: number | null;
	tournamentTeamId: number;
	/** Indicates that this bracket defaults to checked in and this team has been explicitly checked out from it */
	isCheckOut: Generated<DBBoolean>;
}

interface TournamentTeamMember {
	createdAt: Generated<number>;
	inGameName: string | null;
	tournamentTeamId: number;
	userId: number;
	role: Generated<"OWNER" | "MANAGER" | "REGULAR">;
	isStayAsSub: Generated<DBBoolean>;
	/** Set when the member was added to the roster after registration closed. */
	isSub: Generated<DBBoolean>;
	/** Set when the member was added to the roster by the tournament organizer instead of joining on their own. */
	isOrganizerAdded: Generated<DBBoolean>;
	/** Denormalized from TournamentTeam.isLooking */
	isLooking: Generated<DBBoolean>;
}

/** Stable shadow of a tournament team's identity that survives the team's hard-deletion, so the audit log can still resolve its name. */
interface TournamentTeamHistory {
	/** Surrogate key. Audit log rows reference this so a reused `TournamentTeam.id` can never collide with an older team's history. */
	id: GeneratedAlways<number>;
	/** Mirrors the original `TournamentTeam.id` at creation time. Informational only; not a live or unique foreign key, so it is not cascade-deleted with the team and may repeat across teams that reused an id. */
	tournamentTeamId: number;
	tournamentId: number;
	name: string;
}

interface TournamentAuditLog {
	id: GeneratedAlways<number>;
	tournamentId: number;
	type: TournamentAuditLogType;
	actorUserId: number;
	/** The affected member, for member-level events. `null` for team-level events. */
	subjectUserId: number | null;
	/** References {@link TournamentTeamHistory.id} so the team name stays resolvable after the team is hard-deleted. */
	tournamentTeamHistoryId: number | null;
	metadata: JSONColumnTypeNullable<TournamentAuditLogMetadata>;
	createdAt: Generated<number>;
}

interface TournamentOrganization {
	id: GeneratedAlways<number>;
	name: string;
	slug: string;
	description: string | null;
	socials: JSONColumnTypeNullable<string[]>;
	avatarImgId: number | null;
	isEstablished: Generated<DBBoolean>;
	/** Archived by a site admin: its page only says so, its tournaments stay linked to it. Left out of member lists, search and the organization picker. */
	isArchived: Generated<DBBoolean>;
	/** Discord webhook the tournament helpdesk's new posts and TO requests go to, for tournaments outside a series that has its own. Secret: only for the organization's admins. */
	helpdeskWebhookUrl: string | null;
}

interface TournamentOrganizationMember {
	organizationId: number;
	userId: number;
	role: TournamentOrganizationRole;
	roleDisplayName: string | null;
}

interface TournamentOrganizationBadge {
	organizationId: number;
	badgeId: number;
}

interface TournamentOrganizationSeries {
	id: GeneratedAlways<number>;
	organizationId: number;
	name: string;
	description: string | null;
	substringMatches: JSONColumnType<string[]>;
	showLeaderboard: Generated<DBBoolean>;
	tierHistory: JSONColumnTypeNullable<TournamentTierNumber[]>;
	/** Discord webhook the series' tournament helpdesk messages go to, overriding the organization's. Secret: only for the organization's admins. */
	helpdeskWebhookUrl: string | null;
}

interface TournamentBracketProgressionOverride {
	sourceBracketIdx: number;
	destinationBracketIdx: number;
	tournamentTeamId: number;
	tournamentId: number;
}

interface TournamentOrganizationBannedUser {
	organizationId: number;
	userId: number;
	privateNote: string | null;
	updatedAt: Generated<number>;
	expiresAt: number | null;
}

/** Mutual friendship between two users. Invariant: userOneId < userTwoId. */
interface Friendship {
	id: GeneratedAlways<number>;
	userOneId: number;
	userTwoId: number;
	createdAt: Generated<number>;
	/** userOne keeps this friend at the top of their friends list */
	isPinnedByUserOne: Generated<DBBoolean>;
	/** userTwo keeps this friend at the top of their friends list */
	isPinnedByUserTwo: Generated<DBBoolean>;
}

/** Something a user did that their friends' feeds show, derived from their play history by the feed indexer routine. */
interface FeedEvent {
	id: GeneratedAlways<number>;
	userId: number;
	type: FeedEventType;
	at: number;
	data: JSONColumnType<FeedEventData>;
}

/** What a user thought of a feed post, one row per post they gave feedback on. */
interface FeedFeedback {
	id: GeneratedAlways<number>;
	userId: number;
	itemType: FeedItemType;
	/** `at` of the post, tells apart the posts of the same type */
	itemAt: number;
	kind: FeedFeedbackKind;
	comment: string | null;
	createdAt: Generated<number>;
}

/** A comment on a feed post, shared by everyone whose feed has the post. */
interface FeedComment {
	id: GeneratedAlways<number>;
	/** `id` of the post, see `FeedItemIds` */
	itemId: string;
	authorId: number;
	/** Generated by the client so a sent comment can be matched to its optimistic copy */
	publicId: string;
	contents: string;
	createdAt: Generated<number>;
}

/** A "Booyah!" on a feed post. */
interface FeedReaction {
	/** `id` of the post, see `FeedItemIds` */
	itemId: string;
	userId: number;
	createdAt: Generated<number>;
}

/** How far the feed indexer has gotten in a source, a timestamp or a row id depending on the source. */
interface FeedIndexerCursor {
	source: string;
	position: number;
}

/** Pending friend request from one user to another. */
interface FriendRequest {
	id: GeneratedAlways<number>;
	senderId: number;
	receiverId: number;
	createdAt: Generated<number>;
}

interface UnvalidatedUserSubmittedImage {
	id: GeneratedAlways<number>;
	submitterUserId: number;
	url: string;
	/** When was the image validated? If `null` should be hidden from other users. */
	validatedAt: number | null;
}

interface User {
	/** 1 = permabanned, timestamp = ban active till then */
	banned: Generated<number | null>;
	bannedReason: string | null;
	/** When the current or latest ban started, changing an ongoing ban keeps it. Null for bans that started before it was stored. */
	bannedAt: number | null;
	/** A banned user may use the site helpdesk until staff revoke it. Lasts until the ban ends, a new ban starts without it. */
	isHelpdeskRevoked: Generated<DBBoolean>;
	/** Shown on user card */
	shortBio: string | null;
	commissionsOpen: Generated<DBBoolean>;
	commissionsOpenedAt: number | null;
	commissionText: string | null;
	country: string | null;
	customTheme: JSONColumnTypeNullable<CustomTheme>;
	customUrl: string | null;
	/** Hash of the Discord avatar `syncedAvatarImgId` was copied from, for noticing when it changes. */
	discordAvatar: string | null;
	/** Avatar uploaded by the user, shown over `syncedAvatarImgId`. */
	customAvatarImgId: number | null;
	/** Avatar copied from the account the user logs in with. */
	syncedAvatarImgId: number | null;
	/** `null` for placeholder players. */
	discordId: string | null;
	/** Name shown unless `customName` is set: the Discord display name, synced on log in, or for placeholder players the name the organizer typed. */
	defaultName: string;
	customName: string | null;
	/** coalesce(customName, defaultName) */
	username: ColumnType<string, never, never>;
	/** Name the user is shown under in tournaments, set by organizers of established organizations. `null` = their `username` is used. */
	tournamentName: string | null;
	discordUniqueName: string | null;
	id: GeneratedAlways<number>;
	inGameName: string | null;
	isArtist: Generated<DBBoolean>;
	isVideoAdder: Generated<DBBoolean>;
	isTournamentOrganizer: Generated<DBBoolean>;
	isApiAccesser: Generated<DBBoolean>;
	/** May make public map notes without being a supporter. */
	isPublicMapNoteAdder: Generated<DBBoolean>;
	/** Player without an account, added by a LAN tournament's organizer to a team. Belongs to that one tournament only, can't log in and is left out of searches, leaderboards and notifications until an admin merges it into the real user's account. */
	isPlaceholder: Generated<DBBoolean>;
	/** One of the fixed pool of placeholder players (always `isPlaceholder` too) that fill the fake teams of test tournaments. Shared by every test tournament, so it is never claimed into an account. */
	isFakePlayer: Generated<DBBoolean>;
	languages: JSONColumnTypeNullable<UnifiedLanguageCode[]>;
	pronouns: JSONColumnTypeNullable<Pronouns>;
	patronStartedAt: number | null;
	patronTier: number | null;
	patronExpiresAt: number | null;
	twitch: string | null;
	bsky: string | null;
	vc: Generated<UserVoiceChat>;
	youtubeId: string | null;
	youtubeName: string | null;
	mapModePreferences: JSONColumnTypeNullable<UserMapModePreferences>;
	weaponPool: JSONColumnTypeNullable<WeaponPoolEntry[]>;
	plusSkippedForSeasonNth: number | null;
	/** Avoids Splattercolor Screen by the old setting, which `noScreenNew` replaces. Both count until this is dropped, read them through `avoidsScreen()` */
	noScreen: Generated<DBBoolean>;
	/** Avoids Splattercolor Screen: it is banned in every match the user plays. Enabled by acknowledging what it is for, after which only staff can turn it off. Takes the name `noScreen` once that is dropped */
	noScreenNew: Generated<DBBoolean>;
	buildSorting: JSONColumnTypeNullable<BuildSort[]>;
	preferences: JSONColumnTypeNullable<UserPreferences>;
	/** Can be null because we did not always save this. */
	createdAt: number | null;
	joinOrder: number | null;
	/** User card banner preset, raw text (not JSON): a hex code ("#8b0000") or a stage id ("16"). `bannerImgId` takes precedence. */
	bannerPresetImg: string | null;
	/** Supporter-uploaded user card banner (UserSubmittedImage id). Takes precedence over `bannerPresetImg`. */
	bannerImgId: number | null;
	/** Card stat types the user has chosen to hide from their card. */
	hiddenCardStats: JSONColumnTypeNullable<Array<HideableUserCardStat>>;
	/** Div in the latest finished LUTI (e.g. "2" or "X"). Must have been in a team that did not drop and the user played at least one match (got result as well) */
	div: string | null;
	/** LUTI season `div` was earned in. */
	divSeason: number | null;
	/** Peak XP as indicated by the user. Should have either `takoroka` or `tentatek` key defined but not both. */
	unverifiedPeakXP: JSONColumnTypeNullable<PeakXP>;
	/** Division the user card's XP is taken from. `null` when the user has not picked one, showing their highest XP across both. */
	xpDivision: XRankPlacementRegion | null;
	/** Site status the user picked. What others see also depends on whether they have the site open, see `Presence.effectiveStatus`. */
	presenceChoice: Generated<PresenceChoice>;
}

interface UserResultHighlight {
	teamId: number;
	userId: number;
}

/** Read-only. See {@link DB} for how this view relates to `UnvalidatedUserSubmittedImage`. */
interface UserSubmittedImage {
	id: GeneratedAlways<number>;
	submitterUserId: number | null;
	url: string;
	/** Never `null` in practice, the view filters unvalidated rows out. */
	validatedAt: number | null;
}

/** FTS5 trigram index over User's searchable columns (external content table,
 * kept in sync with triggers). Only meant for reading: filter with
 * `match` and join `rowid` to `User.id`. */
interface UserSearch {
	rowid: GeneratedAlways<number>;
	username: GeneratedAlways<string | null>;
	inGameName: GeneratedAlways<string | null>;
	discordUniqueName: GeneratedAlways<string | null>;
	customUrl: GeneratedAlways<string | null>;
}

interface UserWeaponPool {
	userId: number;
	sortOrder: number;
	weaponSplId: MainWeaponId;
	isFavorite: Generated<DBBoolean>;
}

interface TenStarWeapon {
	userId: number;
	weaponSplId: MainWeaponId;
}

interface UserFriendCode {
	friendCode: string;
	userId: number;
	submitterUserId: number;
	createdAt: Generated<number>;
}

interface UserAvatarAccessory {
	id: GeneratedAlways<number>;
	userId: number;
	accessory: AvatarAccessoryId;
	placement: JSONColumnType<AvatarAccessoryPlacement>;
	/** The avatar with the accessory drawn on it (`UnvalidatedUserSubmittedImage` id). */
	imgId: number;
	/** The avatar image `imgId` was drawn on. `null` once that avatar was replaced, then the composite is stale and not shown. */
	baseImgId: number | null;
	/** End of the accessory's season, from then on the plain avatar is shown again. */
	expiresAt: number;
}

interface UserWidget {
	userId: number;
	index: Generated<number>;
	widget: JSONColumnType<StoredWidget>;
}

/**
 * One row each time a user enters SendouQ: creates a group, joins one or queues again from a match.
 * Kept after the group is gone, unlike `Group`/`GroupMember` whose rows an unmatched group deletes
 * when it leaves, so it counts the players who never got a match too.
 *
 * @example
 * -- SendouQ players per UTC hour on one day
 * select strftime('%H', "createdAt", 'unixepoch') as "hour", count(distinct "userId")
 * from "SendouQActivity"
 * where "createdAt" >= unixepoch('2026-12-16') and "createdAt" < unixepoch('2026-12-17')
 * group by "hour";
 */
interface SendouQActivity {
	userId: number;
	createdAt: Generated<number>;
}
interface ApiToken {
	id: GeneratedAlways<number>;
	userId: number;
	token: string;
	type: Generated<ApiTokenType>;
	createdAt: Generated<number>;
}

/** Splatoon 3 stream live right now, replaced wholesale on every sync. */
interface LiveStream {
	id: GeneratedAlways<number>;
	platform: StreamPlatform;
	/** Twitch login or YouTube channel id */
	account: string;
	/** Id of the live video, `null` on Twitch where the channel is the stream. */
	videoId: string | null;
	/** User whose Twitch/YouTube connection the account is. */
	userId: number | null;
	viewerCount: number;
	thumbnailUrl: string;
}

/** Overlay broadcast of one of the tournament's cast accounts (`Tournament.castAccounts`). Created on its first write or with its chat room once the cast account is set. */
interface TournamentBroadcast {
	id: GeneratedAlways<number>;
	tournamentId: number;
	platform: StreamPlatform;
	/** Twitch login or YouTube channel id, as in the cast account */
	account: string;
	/** Producer state: what is on air and what is staged to go on air next */
	state: JSONColumnType<BroadcastStoredState>;
	/** Theme, not staged */
	settings: JSONColumnType<BroadcastSettings>;
	/** Chat of the tournament's organizers and streamers producing the broadcast, created once the cast account is set */
	chatRoomId: number | null;
	createdAt: Generated<number>;
}

/** A user's OBS setup, the same in every tournament: their OBS URL showing the tournament broadcast they last pointed it at. */
interface UserBroadcastSetup {
	id: GeneratedAlways<number>;
	userId: number;
	/** Secret of the URL, OBS has no session */
	programKey: string;
	/** `null` until pointed at a broadcast, or after the broadcast was deleted */
	broadcastId: number | null;
	/** How the OBS URL mutes the capture card off the game scene, `null` leaves its audio alone */
	obsAudio: JSONColumnTypeNullable<BroadcastObsAudio>;
	createdAt: Generated<number>;
}

/** The user's personal iCalendar feed of their own events. */
interface UserCalendarFeed {
	id: GeneratedAlways<number>;
	userId: number;
	/** Secret of the feed URL, calendar apps have no session */
	token: string;
	createdAt: Generated<number>;
}

/** Account seen streaming the tournament while it was running, used to find match VoDs afterwards. */
interface TournamentStreamer {
	id: GeneratedAlways<number>;
	/** Null for cast accounts not linked to a sendou.ink user. */
	userId: number | null;
	tournamentId: number;
	platform: StreamPlatform;
	account: string;
}

/** Viewer count of a running tournament's participant or cast stream at one sync of the live streams. */
interface TournamentStreamViewerCount {
	id: GeneratedAlways<number>;
	tournamentId: number;
	/** Null for cast accounts not linked to a sendou.ink user. */
	userId: number | null;
	platform: StreamPlatform;
	/** Twitch login or YouTube channel id */
	account: string;
	viewerCount: number;
	/** When the count was read, the same for every sample of one sync. */
	timestamp: number;
}

interface ExternalStream {
	id: GeneratedAlways<number>;
	name: string;
	url: string;
	avatarImgId: number | null;
	startsAt: number;
	createdAt: Generated<number>;
}

/** Past broadcast VoD of a tournament match with the offset to jump to the match. */
interface TournamentMatchVod {
	id: GeneratedAlways<number>;
	matchId: number;
	userId: number | null;
	platform: StreamPlatform;
	account: string;
	platformVideoId: string;
	timestampSeconds: number;
	viewCount: number;
	/** When to next check the video still exists and refresh its view count, `null` = never (YouTube). */
	checkAfter: number | null;
}

interface UserDiscordToken {
	userId: number;
	accessToken: string;
	refreshToken: string;
	expiresAt: number;
}

interface BanLog {
	id: GeneratedAlways<number>;
	userId: number;
	banned: number | null;
	bannedReason: string | null;
	bannedByUserId: number;
	createdAt: Generated<number>;
}

interface ModNote {
	id: GeneratedAlways<number>;
	userId: number;
	authorId: number;
	text: string;
	createdAt: Generated<number>;
	isDeleted: Generated<DBBoolean>;
}

interface UserReport {
	id: GeneratedAlways<number>;
	reportedUserId: number;
	reporterUserId: number;
	category: UserReportCategory;
	description: string;
	matchId: number | null;
	createdAt: Generated<number>;
}

interface Video {
	id: GeneratedAlways<number>;
	submitterUserId: number;
	title: string;
	type: (typeof videoMatchTypes)[number];
	/** When the video was published on YouTube. Day precision only, stored as noon UTC of that day. */
	youtubePublishedAt: number;
	youtubeId: string;
}

interface VideoMatch {
	id: GeneratedAlways<number>;
	mode: ModeShort;
	stageId: StageId;
	startsAt: number;
	videoId: number;
}

interface VideoMatchPlayer {
	player: number;
	playerName: string | null;
	playerUserId: number | null;
	videoMatchId: number;
	weaponSplId: number;
}

export type UserVoiceChat = "YES" | "NO" | "LISTEN_ONLY";

interface VoiceSession {
	id: GeneratedAlways<number>;
	/** `null` once the chat room has been deleted. The session stays for the statistics. */
	roomId: number | null;
	roomType: ChatRoomType;
	feature: VoiceFeature;
	userId: number;
	platform: VoicePlatform;
	/** Members of the room who could have joined voice when this session started based on voice chat settings. We need these to check for adoption. */
	eligibleMemberCount: number;
	/** The joiner's own voice chat setting ({@link User.vc}) when they joined. */
	vcPreference: UserVoiceChat;
	dailySessionId: string | null;
	createdAt: Generated<number>;
	connectedAt: number | null;
	leftAt: number | null;
	/** Billed seconds in the call as reported by Daily, `null` until its webhook connects. */
	durationSeconds: number | null;
	leaveReason: VoiceLeaveReason | null;
	networkQualityState: VoiceNetworkQualityState | null;
	lowQualitySeconds: Generated<number>;
	talkSeconds: Generated<number>;
	inputMode: VoiceInputMode | null;
}

interface VoiceClientError {
	id: GeneratedAlways<number>;
	voiceSessionId: number | null;
	userId: number;
	kind: VoiceClientErrorKind;
	detail: string | null;
	platform: VoicePlatform;
	createdAt: Generated<number>;
}

interface VoiceFeedback {
	id: GeneratedAlways<number>;
	voiceSessionId: number;
	userId: number;
	/** 1-5 */
	rating: number;
	comment: string | null;
	createdAt: Generated<number>;
}

interface VoiceSettings {
	id: GeneratedAlways<number>;
	/** Manual kill switch. */
	isDisabled: Generated<DBBoolean>;
	isSendouQDisabled: Generated<DBBoolean>;
	isLobbiesDisabled: Generated<DBBoolean>;
	isTournamentsDisabled: Generated<DBBoolean>;
	isLfgDisabled: Generated<DBBoolean>;
	updatedAt: number | null;
	updatedByUserId: number | null;
}

interface XRankPlacement {
	badges: string;
	bannerSplId: number;
	id: GeneratedAlways<number>;
	mode: ModeShort;
	month: number;
	name: string;
	nameDiscriminator: string;
	playerId: number;
	power: number;
	rank: number;
	region: XRankPlacementRegion;
	title: string;
	weaponSplId: MainWeaponId;
	year: number;
}

interface ScrimPost {
	id: GeneratedAlways<number>;
	startsAt: number;
	/** Optional end of time range indicating team accepts scrims starting between startsAt and rangeEndsAt */
	rangeEndsAt: number | null;
	/** Highest LUTI div accepted */
	maxDiv: number | null;
	/** Lowest LUTI div accepted */
	minDiv: number | null;
	text: string | null;
	chatRoomId: number | null;
	/** Refers to the team looking for the team (can also be a pick-up) */
	teamId: number | null;
	managedByAnyone: DBBoolean;
	canceledAt: number | null;
	canceledByUserId: number | null;
	cancelReason: string | null;
	/** When the post was made was it scheduled for a future time slot (as opposed to looking now) */
	isScheduledForFuture: Generated<DBBoolean>;
	/** Maps/modes the scrim is available for. If null means no preference unless "mapsTournamentId" is set */
	maps: "SZ" | "ALL" | "RANKED" | null;
	/** If set, specifies the maps of a tournament to play */
	mapsTournamentId: number | null;
	createdAt: Generated<number>;
	updatedAt: Generated<number>;
}

interface ScrimMapList {
	id: GeneratedAlways<number>;
	scrimPostId: number;
	side: "ALPHA" | "BRAVO";
	source: "TOURNAMENT" | "POOL";
	tournamentId: number | null;
	serializedPool: string | null;
	updatedAt: number;
}

interface ScrimMap {
	id: GeneratedAlways<number>;
	scrimPostId: number;
	index: Generated<number>;
	mode: ModeShort;
	stageId: StageId;
	winnerSide: "ALPHA" | "BRAVO" | null;
	reportedAt: number | null;
	reportedByUserId: number | null;
}

interface ScrimPostUser {
	scrimPostId: number;
	userId: number;
	isOwner: DBBoolean;
}

interface ScrimPickupRoster {
	id: GeneratedAlways<number>;
	userId: number;
	/** When the roster was last used to make a scrim post */
	usedAt: Generated<number>;
}

interface ScrimPickupRosterUser {
	scrimPickupRosterId: number;
	/** Member of the pick-up roster, excluding the roster's owner */
	userId: number;
}

interface ScrimPostRequest {
	id: GeneratedAlways<number>;
	scrimPostId: number;
	teamId: number | null;
	message: string | null;
	/** Specific time selected by requester (required when post has rangeEndsAt) */
	startsAt: number | null;
	isAccepted: Generated<DBBoolean>;
	createdAt: Generated<number>;
}

interface ScrimPostRequestUser {
	scrimPostRequestId: number;
	userId: number;
	isOwner: DBBoolean;
}

interface Lobby {
	id: GeneratedAlways<number>;
	/** Plays like everyone else and is the lobby's sole admin. Passed on to the longest-tenured participant when they leave. */
	hostUserId: number;
	name: string;
	description: string | null;
	label: LobbyLabel;
	startsAt: number;
	bestOf: LobbyBestOf;
	modes: JSONColumnType<ModeShort[]>;
	/** Maps the sets are played on in plain rotation, `null` = picked from the players' match profile map preferences among `modes` */
	mapPool: JSONColumnTypeNullable<ModeWithStage[]>;
	/** Tournament `mapPool` was copied from, `null` for a custom one */
	mapsTournamentId: number | null;
	/** How many fit in the room: 8 players plus up to 2 spectators, the rest are waitlisted */
	roomSize: LobbyRoomSize;
	/** Whether the players of a set get random weapons, rolled when the set starts */
	weaponRandomizer: Generated<LobbyWeaponRandomizer>;
	/** Signing up makes a `LobbyApplication` the host approves or denies, instead of a participant right away */
	isApplicationRequired: Generated<DBBoolean>;
	/** Common chat used while pending and by spectators */
	chatRoomId: number | null;
	/** When check-in opened (enough signed up, the start near), its notification sent. Stays open from then on */
	checkInOpenedAt: number | null;
	/** Since when the started lobby has had no set being played, `null` while one is (or before the start) */
	pendingSince: number | null;
	endedAt: number | null;
	/**
	 * Secret of the lobby's invite link, which shows the lobby whatever its visibility. A link-only lobby has
	 * no `ContentVisibility` rows, so only participants and those with the link see it
	 */
	shareKey: string;
	createdAt: Generated<number>;
}

interface LobbyParticipant {
	id: GeneratedAlways<number>;
	lobbyId: number;
	userId: number;
	status: LobbyParticipantStatus;
	/** Leaves the lobby once the current set is confirmed */
	isDroppingAfterSet: Generated<DBBoolean>;
	/** Set by the host, sits out every set until the host resumes them */
	isSittingOut: Generated<DBBoolean>;
	/** Order of the waitlist and of host succession. Reset when signing up again. */
	joinedAt: Generated<number>;
}

/** Kicked out of the lobby by the host, can't sign up for it again. */
interface LobbyKickedUser {
	lobbyId: number;
	userId: number;
	createdAt: Generated<number>;
}

/** Asked to join a lobby that requires applying. Approving makes a participant of them, denying keeps them from applying again. */
interface LobbyApplication {
	lobbyId: number;
	userId: number;
	/** The host denied it, `null` while pending */
	deniedAt: number | null;
	createdAt: Generated<number>;
}

/** Left the lobby (or was removed by it) after playing a set without being kicked, keeps access to its chat. */
interface LobbyLeftUser {
	lobbyId: number;
	userId: number;
	createdAt: Generated<number>;
}

/** One best-of, teams shuffled from the participants in the room. */
interface LobbySet {
	id: GeneratedAlways<number>;
	lobbyId: number;
	bestOf: LobbyBestOf;
	/** A player of this side left mid-set, so the set is over and lost for them without confirmation */
	forfeitingSide: LobbySide | null;
	/** The team asked to confirm the result said it is wrong, cleared when the result changes */
	disputedAt: number | null;
	confirmedAt: number | null;
	confirmedByUserId: number | null;
	/** Team chat of the set's alpha side */
	alphaChatRoomId: number | null;
	bravoChatRoomId: number | null;
	/** Weapons the lobby's weapon randomizer rolled for each side's players to pick from when the set started, `null` when it was off */
	rolledWeapons: JSONColumnTypeNullable<LobbyRolledWeapons>;
	/** A player of the set avoids Splattercolor Screen, decided as the set started */
	noScreen: Generated<DBBoolean>;
	createdAt: Generated<number>;
}

interface LobbySetParticipant {
	setId: number;
	userId: number;
	/** `null` = sat the set out */
	side: LobbySide | null;
}

/** A map of a set, generated with the set and reported as it is played */
interface LobbyGame {
	id: GeneratedAlways<number>;
	setId: number;
	index: Generated<number>;
	mode: ModeShort;
	stageId: StageId;
	/** Whose map pools the map was picked from, `null` for sets started before it was stored */
	source: LobbyMapSource | null;
	winnerSide: LobbySide | null;
	reportedAt: number | null;
	reportedByUserId: number | null;
}

/** Asking the waitlist to confirm they are present, to fill vacant slots of the room. */
interface LobbyReadyCheck {
	id: GeneratedAlways<number>;
	lobbyId: number;
	/** End of the waitlist's priority, after it slots are first come, first served */
	expiresAt: number;
	createdAt: Generated<number>;
}

interface LobbyReadyCheckUser {
	readyCheckId: number;
	userId: number;
	confirmedAt: number | null;
}

/** A player's place on the lobby's leaderboard, saved when the lobby ends. Only those who played a finished set. */
interface LobbyResult {
	lobbyId: number;
	userId: number;
	/** Players with the same record share the placement */
	placement: number;
}

/**
 * One audience step of a scrim post's or a lobby's visibility schedule (exactly one of the entity columns is set).
 * The entity is visible to a viewer when a row with `visibleFrom` in the past matches them.
 */
interface ContentVisibility {
	id: GeneratedAlways<number>;
	scrimPostId: number | null;
	lobbyId: number | null;
	visibleFrom: number;
	/** Exactly one of `associationId`, `plusTier`, `friendsOfUserId` and `isPublic` describes the audience */
	associationId: number | null;
	/** Plus Server members of this tier or a higher one (lower number) */
	plusTier: number | null;
	/** Friends of this user and the user themselves, the content's creator */
	friendsOfUserId: number | null;
	isPublic: Generated<DBBoolean>;
}

interface Association {
	id: GeneratedAlways<number>;
	name: string;
	inviteCode: string;
	createdAt: Generated<number>;
}

interface AssociationMember {
	userId: number;
	associationId: number;
	/** MANAGER can also share the invite link, ADMIN (one per association) can also manage the members */
	role: "MEMBER" | "MANAGER" | "ADMIN";
}

interface Notification {
	id: GeneratedAlways<number>;
	type: NotificationValue["type"];
	meta: JSONColumnTypeNullable<Record<string, number | string>>;
	pictureUrl: string | null;
	createdAt: Generated<number>;
}

interface NotificationUser {
	notificationId: number;
	userId: number;
	seen: Generated<DBBoolean>;
}

/** A subscription of user's browser indicating where push notifications can be sent to. */
interface NotificationUserSubscription {
	id: GeneratedAlways<number>;
	userId: number;
	subscription: JSONColumnType<NotificationSubscription>;
}

interface SplatoonRotation {
	id: GeneratedAlways<number>;
	type: SplatoonRotationType;
	mode: RankedModeShort;
	stageId1: number;
	stageId2: number;
	startsAt: number;
	endsAt: number;
}

/** One week of availability a user reported. The row existing means the week was submitted, which is what tells "unavailable all week" (submitted, no slots) apart from "unknown" (no row). */
interface AvailabilityWeek {
	id: GeneratedAlways<number>;
	userId: number;
	/** Monday 00:00 of the week, in `timezone` */
	weekStartsAt: number;
	/** IANA timezone the week was reported in, which the day notes' dates are relative to */
	timezone: string;
	createdAt: Generated<number>;
	updatedAt: Generated<number>;
}

/** A range the user is available for. Absolute, so a range crossing midnight is one row like any other. */
interface AvailabilitySlot {
	id: GeneratedAlways<number>;
	availabilityWeekId: number;
	startsAt: number;
	endsAt: number;
}

interface AvailabilityDayNote {
	availabilityWeekId: number;
	/** YYYY-MM-DD, in the week's `timezone` */
	date: string;
	text: string;
}

/** Something the team does together that is not a tournament or a scrim, e.g. a VoD review. Blocks the members' availability. */
interface TeamEvent {
	id: GeneratedAlways<number>;
	teamId: number;
	/** User who created the event. Null if their account has since been deleted. */
	authorId: number | null;
	name: string;
	startsAt: number;
	endsAt: number;
	createdAt: Generated<number>;
}

/** Participant of a team event limited to selected members. No rows for an event = the whole team takes part. */
interface TeamEventMember {
	teamEventId: number;
	userId: number;
}

export type Tables = { [P in keyof DB]: Selectable<DB[P]> };
export type TablesInsertable = { [P in keyof DB]: Insertable<DB[P]> };

/**
 * Every table and view. Views (marked below) are read-only. Base table / filtered view pairs use an
 * `All` or `Unvalidated` prefix on the table (`AllTeam`/`Team`, `UnvalidatedUserSubmittedImage`/`UserSubmittedImage`): write to
 * the prefixed table, read from the view unless you want the filtered-out rows.
 */
export interface DB {
	/** Table backing the `Team` view. Includes soft-deleted teams. */
	AllTeam: Team;
	/** Table backing the `TeamMember` & `TeamMemberWithSecondary` views. Includes members who have left and members of deleted teams. */
	AllTeamMember: TeamMember;
	ApiToken: ApiToken;
	Art: Art;
	LiveStream: LiveStream;
	ArtTag: ArtTag;
	ArtUserMetadata: ArtUserMetadata;
	TaggedArt: TaggedArt;
	Badge: Badge;
	BadgeManager: BadgeManager;
	/** VIEW, read-only. `TournamentBadgeOwner` rows plus a synthetic patron badge row per patron of tier 2+. */
	BadgeOwner: BadgeOwner;
	TournamentBadgeOwner: TournamentBadgeOwner;
	BanLog: BanLog;
	ModNote: ModNote;
	Build: Build;
	BuildAbilitySum: BuildAbilitySum;
	BuildWeapon: BuildWeapon;
	BuildWeaponAbility: BuildWeaponAbility;
	CalendarEvent: CalendarEvent;
	CalendarEventBadge: CalendarEventBadge;
	CalendarEventDate: CalendarEventDate;
	CalendarEventResultPlayer: CalendarEventResultPlayer;
	CalendarEventResultTeam: CalendarEventResultTeam;
	CalendarEventVenue: CalendarEventVenue;
	ChatCustomImage: ChatCustomImage;
	ChatMessage: ChatMessage;
	ChatMessageReadIndicator: ChatMessageReadIndicator;
	ChatRoom: ChatRoom;
	DailyCounter: DailyCounter;
	DailyCounterVisitor: DailyCounterVisitor;
	ExternalStream: ExternalStream;
	Group: Group;
	GroupLike: GroupLike;
	GroupMatch: GroupMatch;
	GroupMatchCancelReport: GroupMatchCancelReport;
	GroupMatchCancelReportPlayer: GroupMatchCancelReportPlayer;
	GroupMatchContinueVote: GroupMatchContinueVote;
	GroupMatchMap: GroupMatchMap;
	GroupMember: GroupMember;
	GroupReadyCheck: GroupReadyCheck;
	GroupReadyCheckConfirmation: GroupReadyCheckConfirmation;
	GroupSuggestion: GroupSuggestion;
	IngestedMatch: IngestedMatch;
	IngestedMatchLink: IngestedMatchLink;
	PrivateUserNote: PrivateUserNote;
	MapNote: MapNote;
	MapNoteTab: MapNoteTab;
	LogInLink: LogInLink;
	HelpdeskPost: HelpdeskPost;
	HelpdeskPostImage: HelpdeskPostImage;
	HelpdeskPostParticipant: HelpdeskPostParticipant;
	LFGPost: LFGPost;
	MapPoolMap: MapPoolMap;
	MapResult: MapResult;
	ModActionLog: ModActionLog;
	ModAuditLog: ModAuditLog;
	PlayerResult: PlayerResult;
	PlusSuggestion: PlusSuggestion;
	PlusTier: PlusTier;
	PlusVote: PlusVote;
	/** VIEW, read-only. `PlusVote` rows aggregated per (votedId, tier, month, year) with the average score. */
	PlusVotingResult: PlusVotingResult;
	ReportedWeapon: ReportedWeapon;
	Skill: Skill;
	SkillTeamUser: SkillTeamUser;
	LeaderboardTeamSkip: LeaderboardTeamSkip;
	SeedingSkill: SeedingSkill;
	SplatoonPlayer: SplatoonPlayer;
	/** VIEW over `AllTeam`, excludes soft-deleted teams. Insert/update via `AllTeam`. */
	Team: Team;
	/** VIEW over `AllTeamMember`, excludes members who have left, members of deleted teams, and members whose secondary team this is. Insert/update via `AllTeamMember`. */
	TeamMember: TeamMember;
	/** VIEW over `AllTeamMember`, same as `TeamMember` but also includes rows where this is the member's secondary (i.e. non-main) team. Insert/update via `AllTeamMember`. */
	TeamMemberWithSecondary: TeamMember;
	TeamMemberStint: TeamMemberStint;
	Tournament: Tournament;
	TournamentDivisionTier: TournamentDivisionTier;
	TournamentStaff: TournamentStaff;
	TournamentStation: TournamentStation;
	TournamentMatchStation: TournamentMatchStation;
	TournamentMatchStationNotification: TournamentMatchStationNotification;
	TournamentStreamQueueEntry: TournamentStreamQueueEntry;
	TournamentGroup: TournamentGroup;
	TournamentLFGLike: TournamentLFGLike;
	TournamentMatch: TournamentMatch;
	TournamentMatchScheduleProposal: TournamentMatchScheduleProposal;
	TournamentMatchPickBanEvent: TournamentMatchPickBanEvent;
	TournamentMatchToRequest: TournamentMatchToRequest;
	TournamentMatchGameResult: TournamentMatchGameResult;
	TournamentMatchGameResultParticipant: TournamentMatchGameResultParticipant;
	TournamentResult: TournamentResult;
	TournamentRound: TournamentRound;
	TournamentStage: TournamentStage;
	TournamentTeam: TournamentTeam;
	TournamentTeamCheckIn: TournamentTeamCheckIn;
	TournamentTeamMember: TournamentTeamMember;
	TournamentTeamHistory: TournamentTeamHistory;
	TournamentAuditLog: TournamentAuditLog;
	TournamentOrganization: TournamentOrganization;
	TournamentOrganizationMember: TournamentOrganizationMember;
	TournamentOrganizationBadge: TournamentOrganizationBadge;
	TournamentOrganizationSeries: TournamentOrganizationSeries;
	TournamentBracketProgressionOverride: TournamentBracketProgressionOverride;
	TournamentOrganizationBannedUser: TournamentOrganizationBannedUser;
	TournamentStreamer: TournamentStreamer;
	TournamentStreamViewerCount: TournamentStreamViewerCount;
	TournamentBroadcast: TournamentBroadcast;
	UserBroadcastSetup: UserBroadcastSetup;
	TournamentMatchVod: TournamentMatchVod;
	Trophy: Trophy;
	TrophyOwner: TrophyOwner;
	SpecialTrophyOwner: SpecialTrophyOwner;
	PendingTrophy: PendingTrophy;
	PendingTrophyApproval: PendingTrophyApproval;
	Friendship: Friendship;
	FeedComment: FeedComment;
	FeedEvent: FeedEvent;
	FeedFeedback: FeedFeedback;
	FeedReaction: FeedReaction;
	FeedIndexerCursor: FeedIndexerCursor;
	FriendRequest: FriendRequest;
	/** Table backing the `UserSubmittedImage` view. Includes images awaiting validation. */
	UnvalidatedUserSubmittedImage: UnvalidatedUserSubmittedImage;
	User: User;
	UserSearch: UserSearch;
	UserAvatarAccessory: UserAvatarAccessory;
	UserResultHighlight: UserResultHighlight;
	/** VIEW over `UnvalidatedUserSubmittedImage`, excludes images awaiting validation. Insert/update via `UnvalidatedUserSubmittedImage`. */
	UserSubmittedImage: UserSubmittedImage;
	UserWeaponPool: UserWeaponPool;
	TenStarWeapon: TenStarWeapon;
	UserFriendCode: UserFriendCode;
	UserWidget: UserWidget;
	SendouQActivity: SendouQActivity;
	UserReport: UserReport;
	Video: Video;
	VideoMatch: VideoMatch;
	VideoMatchPlayer: VideoMatchPlayer;
	VoiceClientError: VoiceClientError;
	VoiceFeedback: VoiceFeedback;
	VoiceSession: VoiceSession;
	VoiceSettings: VoiceSettings;
	XRankPlacement: XRankPlacement;
	ScrimPost: ScrimPost;
	ScrimPostUser: ScrimPostUser;
	ScrimPostRequest: ScrimPostRequest;
	ScrimPostRequestUser: ScrimPostRequestUser;
	ScrimPickupRoster: ScrimPickupRoster;
	ScrimPickupRosterUser: ScrimPickupRosterUser;
	ScrimMapList: ScrimMapList;
	ScrimMap: ScrimMap;
	Association: Association;
	AssociationMember: AssociationMember;
	ContentVisibility: ContentVisibility;
	Lobby: Lobby;
	LobbyApplication: LobbyApplication;
	LobbyGame: LobbyGame;
	LobbyKickedUser: LobbyKickedUser;
	LobbyLeftUser: LobbyLeftUser;
	LobbyParticipant: LobbyParticipant;
	LobbyReadyCheck: LobbyReadyCheck;
	LobbyReadyCheckUser: LobbyReadyCheckUser;
	LobbyResult: LobbyResult;
	LobbySet: LobbySet;
	LobbySetParticipant: LobbySetParticipant;
	Notification: Notification;
	NotificationUser: NotificationUser;
	NotificationUserSubscription: NotificationUserSubscription;
	SavedCalendarEvent: SavedCalendarEvent;
	SplatoonRotation: SplatoonRotation;
	AvailabilityWeek: AvailabilityWeek;
	AvailabilitySlot: AvailabilitySlot;
	AvailabilityDayNote: AvailabilityDayNote;
	TeamEvent: TeamEvent;
	TeamEventMember: TeamEventMember;
	UserDiscordToken: UserDiscordToken;
	UserCalendarFeed: UserCalendarFeed;
}
