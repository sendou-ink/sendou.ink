/**
 * Which columns the dialect reads as `Temporal.Instant`, stored as integer seconds. The type checker keeps the list in
 * sync with `tables.ts`: a column typed as an `Instant`, or a JSON column with one inside, is an error until it is
 * listed here, and so is a listed one that isn't.
 */
import type { Tables } from "./tables";

/** Where a value's times are: the value itself (`true`), in every item of an array or in the listed fields of an object. */
export type TimestampShape =
	| true
	| readonly [TimestampShape]
	| { readonly [field: string]: TimestampShape };

export type TimestampColumns = Readonly<
	Record<string, Readonly<Record<string, TimestampShape>>>
>;

/**
 * Table → column → its {@link TimestampShape}. A table and its view are both listed.
 *
 * @example
 * ScrimPost: { createdAt: true, startsAt: true },
 * Tournament: { settings: { regClosesAt: true, bracketProgression: [{ startTime: true }] } },
 */
export const TIMESTAMP_COLUMNS: TimestampFields<Tables> = {
	AllTeam: { createdAt: true, deletedAt: true },
	AllTeamMember: { createdAt: true, leftAt: true },
	ApiToken: { createdAt: true },
	Art: { createdAt: true },
	ArtTag: { createdAt: true },
	Association: { createdAt: true },
	AvailabilitySlot: { startsAt: true, endsAt: true },
	AvailabilityWeek: { weekStartsAt: true, createdAt: true, updatedAt: true },
	BanLog: { createdAt: true, bannedUntil: true },
	Build: { updatedAt: true },
	BuildWeapon: { updatedAt: true },
	CalendarEvent: { createdAt: true },
	CalendarEventDate: { startsAt: true },
	ChatCustomImage: {
		createdAt: true,
		deletedAt: true,
		moderatorRemovedAt: true,
	},
	ChatMessage: { createdAt: true },
	ChatRoom: { closedAt: true, createdAt: true, expiresAt: true },
	ContentVisibility: { visibleFrom: true },
	ExternalStream: { startsAt: true, createdAt: true },
	FriendRequest: { createdAt: true },
	Friendship: { createdAt: true },
	Group: { createdAt: true, latestActionAt: true },
	GroupLike: { createdAt: true },
	GroupMatch: { confirmedAt: true, createdAt: true },
	GroupMatchCancelReport: { createdAt: true },
	GroupMatchContinueVote: { votedAt: true },
	GroupMatchMap: { reportedAt: true },
	GroupMember: { createdAt: true, missedReadyCheckAt: true },
	GroupReadyCheck: { createdAt: true },
	GroupReadyCheckConfirmation: { createdAt: true },
	GroupSuggestion: { createdAt: true },
	HelpdeskPost: { resolvedAt: true, createdAt: true },
	HelpdeskPostParticipant: { createdAt: true },
	IngestedMatch: { playedAt: true, createdAt: true },
	IngestedMatchLink: { createdAt: true },
	LFGPost: { createdAt: true, updatedAt: true },
	LeaderboardTeamSkip: { createdAt: true },
	Lobby: {
		startsAt: true,
		checkInOpenedAt: true,
		pendingSince: true,
		endedAt: true,
		createdAt: true,
	},
	LobbyApplication: { deniedAt: true, createdAt: true },
	LobbyGame: { reportedAt: true },
	LobbyKickedUser: { createdAt: true },
	LobbyLeftUser: { createdAt: true },
	LobbyParticipant: { joinedAt: true },
	LobbyReadyCheck: { expiresAt: true, createdAt: true },
	LobbyReadyCheckUser: { confirmedAt: true },
	LobbySet: { disputedAt: true, confirmedAt: true, createdAt: true },
	LogInLink: { expiresAt: true },
	MapNote: { createdAt: true },
	ModActionLog: { createdAt: true, metadata: { expiresAt: true } },
	ModAuditLog: { createdAt: true },
	ModNote: { createdAt: true },
	Notification: { createdAt: true },
	PendingTrophy: { createdAt: true, declinedAt: true, acceptedAt: true },
	PendingTrophyApproval: { createdAt: true },
	PlusSuggestion: { createdAt: true, updatedAt: true },
	PlusVote: { becomesValidAt: true },
	PrivateUserNote: { updatedAt: true },
	ReportedWeapon: { createdAt: true },
	SavedCalendarEvent: { createdAt: true },
	ScrimMap: { reportedAt: true },
	ScrimMapList: { updatedAt: true },
	ScrimPickupRoster: { usedAt: true },
	ScrimPost: {
		startsAt: true,
		rangeEndsAt: true,
		canceledAt: true,
		createdAt: true,
		updatedAt: true,
	},
	ScrimPostRequest: { startsAt: true, createdAt: true },
	SendouQActivity: { createdAt: true },
	Skill: { createdAt: true },
	SpecialTrophyOwner: { createdAt: true },
	SplatoonRotation: { startsAt: true, endsAt: true },
	Team: { createdAt: true, deletedAt: true },
	TeamEvent: { startsAt: true, endsAt: true, createdAt: true },
	TeamMember: { createdAt: true, leftAt: true },
	TeamMemberStint: { joinedAt: true, leftAt: true },
	TeamMemberWithSecondary: { createdAt: true, leftAt: true },
	Tournament: {
		vodsLastSyncAt: true,
		settings: { regClosesAt: true, bracketProgression: [{ startTime: true }] },
		preparedMaps: [{ createdAt: true, maps: [{ isPlayableAt: true }] }],
		castedMatchesInfo: { castedMatchHistory: [{ timestamp: true }] },
		seedingSnapshot: { savedAt: true },
	},
	TournamentAuditLog: { createdAt: true },
	TournamentBroadcast: { createdAt: true },
	TournamentLFGLike: { createdAt: true },
	TournamentMatch: { startedAt: true, scheduledAt: true },
	TournamentMatchGameResult: { createdAt: true },
	TournamentMatchPickBanEvent: { createdAt: true },
	TournamentMatchScheduleProposal: { proposedAt: true, createdAt: true },
	TournamentMatchToRequest: { createdAt: true, clearedAt: true },
	TournamentMatchVod: { checkAfter: true },
	TournamentOrganizationBannedUser: { updatedAt: true, expiresAt: true },
	TournamentRound: { isPlayableAt: true },
	TournamentStaff: { createdAt: true },
	TournamentStage: { createdAt: true },
	TournamentStreamQueueEntry: { createdAt: true },
	TournamentStreamViewerCount: { timestamp: true },
	TournamentTeam: { createdAt: true },
	TournamentTeamCheckIn: { checkedInAt: true },
	TournamentTeamMember: { createdAt: true },
	UnvalidatedUserSubmittedImage: { validatedAt: true },
	User: {
		bannedAt: true,
		commissionsOpenedAt: true,
		patronStartedAt: true,
		patronExpiresAt: true,
		createdAt: true,
		bannedUntil: true,
		preferences: { scheduleNudgeDismissedWeekStartsAt: true },
	},
	UserAvatarAccessory: { expiresAt: true },
	UserBroadcastSetup: { createdAt: true },
	UserCalendarFeed: { createdAt: true },
	UserDiscordToken: { expiresAt: true },
	UserFriendCode: { createdAt: true },
	UserReport: { createdAt: true },
	UserSubmittedImage: { validatedAt: true },
	Video: { youtubePublishedAt: true },
	VoiceClientError: { createdAt: true },
	VoiceFeedback: { createdAt: true },
	VoiceSession: { createdAt: true, connectedAt: true, leftAt: true },
	VoiceSettings: { updatedAt: true },
};

/**
 * The fields of `T` that are or contain an `Instant`.
 *
 * @internal
 */
export type TimestampFields<T> = {
	[K in keyof T as [ShapeOf<T[K]>] extends [never] ? never : K]-?: ShapeOf<
		T[K]
	>;
};

type ShapeOf<T> = T extends Temporal.Instant
	? true
	: T extends ReadonlyArray<infer Item>
		? [ShapeOf<Item>] extends [never]
			? never
			: readonly [ShapeOf<Item>]
		: T extends object
			? [keyof TimestampFields<T>] extends [never]
				? never
				: TimestampFields<T>
			: never;
