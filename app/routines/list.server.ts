import { CloseExpiredChatRoomsRoutine } from "./closeExpiredChatRooms";
import { CloseExpiredCommissionsRoutine } from "./closeExpiredCommissions";
import { CloseExpiredContinueVotesRoutine } from "./closeExpiredContinueVotes";
import { ComputeLutiDivsRoutine } from "./computeLutiDivs";
import { DeleteExpiredAvatarAccessoriesRoutine } from "./deleteExpiredAvatarAccessories";
import { DeleteObsoleteMatchVodsRoutine } from "./deleteObsoleteMatchVods";
import { DeleteOldAvailabilityRoutine } from "./deleteOldAvailability";
import { DeleteOldDailyCounterVisitorsRoutine } from "./deleteOldDailyCounterVisitors";
import { DeleteOldExternalStreamsRoutine } from "./deleteOldExternalStreams";
import { DeleteOldNotificationsRoutine } from "./deleteOldNotifications";
import { DeleteOldPendingFriendRequestsRoutine } from "./deleteOldPendingFriendRequests";
import { DeleteOldScrimPickupRostersRoutine } from "./deleteOldScrimPickupRosters";
import { DeleteOldTournamentAuditLogsRoutine } from "./deleteOldTournamentAuditLogs";
import { DeleteOldUnlinkedScannerMatchesRoutine } from "./deleteOldUnlinkedScannerMatches";
import { DeleteOldVoiceTelemetryRoutine } from "./deleteOldVoiceTelemetry";
import { DeleteOrphanArtTagsRoutine } from "./deleteOrphanArtTags";
import { EvictStaleRunningTournamentsRoutine } from "./evictStaleRunningTournaments";
import { ExpireReadyChecksRoutine } from "./expireReadyChecks";
import { FlushDailyCountersRoutine } from "./flushDailyCounters";
import { HelpdeskRecapRoutine } from "./helpdeskRecap";
import { IndexFeedEventsRoutine } from "./indexFeedEvents";
import { LobbiesRoutine } from "./lobbies";
import { NotifyCheckInStartRoutine } from "./notifyCheckInStart";
import { NotifyLeagueMatchStartingSoonRoutine } from "./notifyLeagueMatchStartingSoon";
import { NotifyNoScreenReenableRoutine } from "./notifyNoScreenReenable";
import { NotifyPlusServerVotingRoutine } from "./notifyPlusServerVoting";
import { NotifyScheduleTeamReminderRoutine } from "./notifyScheduleTeamReminder";
import { NotifyScrimStartingSoonRoutine } from "./notifyScrimStartingSoon";
import { NotifySeasonEndRoutine } from "./notifySeasonEnd";
import { NotifySeasonStartRoutine } from "./notifySeasonStart";
import { OptimizeDatabaseRoutine } from "./optimizeDatabase";
import { RefreshTournamentVodsRoutine } from "./refreshTournamentVods";
import { ResolveStaleSQMatchesRoutine } from "./resolveStaleSQMatches";
import { SetOldGroupsAsInactiveRoutine } from "./setOldGroupsAsInactive";
import { SyncDiscordLinkedRolesRoutine } from "./syncDiscordLinkedRoles";
import { SyncLiveStreamsRoutine } from "./syncLiveStreams";
import { SyncSplatoonRotationsRoutine } from "./syncSplatoonRotations";
import { SyncTournamentVodsRoutine } from "./syncTournamentVods";
import { UpdatePatreonDataRoutine } from "./updatePatreonData";

/** hourly at XX:00 */
export const everyHourAt00 = [
	NotifySeasonStartRoutine,
	NotifyPlusServerVotingRoutine,
	NotifyScrimStartingSoonRoutine,
	NotifyLeagueMatchStartingSoonRoutine,
	NotifyNoScreenReenableRoutine,
	SyncSplatoonRotationsRoutine,
	SyncTournamentVodsRoutine,
	RefreshTournamentVodsRoutine,
];

/** hourly at XX:30 */
export const everyHourAt30 = [
	SetOldGroupsAsInactiveRoutine,
	UpdatePatreonDataRoutine,
	CloseExpiredContinueVotesRoutine,
	DeleteOldExternalStreamsRoutine,
	EvictStaleRunningTournamentsRoutine,
	ResolveStaleSQMatchesRoutine,
];

export const daily = [
	NotifySeasonEndRoutine,
	DeleteObsoleteMatchVodsRoutine,
	DeleteOldNotificationsRoutine,
	DeleteOldPendingFriendRequestsRoutine,
	DeleteOldTournamentAuditLogsRoutine,
	DeleteOldScrimPickupRostersRoutine,
	DeleteOldAvailabilityRoutine,
	NotifyScheduleTeamReminderRoutine,
	CloseExpiredCommissionsRoutine,
	CloseExpiredChatRoomsRoutine,
	DeleteOldVoiceTelemetryRoutine,
	DeleteOldDailyCounterVisitorsRoutine,
	DeleteOldUnlinkedScannerMatchesRoutine,
	DeleteOrphanArtTagsRoutine,
	DeleteExpiredAvatarAccessoriesRoutine,
	ComputeLutiDivsRoutine,
	OptimizeDatabaseRoutine,
	SyncDiscordLinkedRolesRoutine,
];

/** daily at 15:00 UTC, when the staff are around */
export const dailyAt15 = [HelpdeskRecapRoutine];

export const everyTenMinutes = [FlushDailyCountersRoutine];

export const everyTwoMinutes = [
	NotifyCheckInStartRoutine,
	ExpireReadyChecksRoutine,
	LobbiesRoutine,
	IndexFeedEventsRoutine,
	// last so a slow Twitch or YouTube holds none of the others back
	SyncLiveStreamsRoutine,
];
