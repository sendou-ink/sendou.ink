export type Notification =
	| NotificationItem<
			"SQ_ADDED_TO_GROUP",
			{
				adderUsername: string;
				/** Missing from notifications sent before 2026-12 */
				groupId?: number;
			}
	  >
	| NotificationItem<"SQ_READY_CHECK">
	| NotificationItem<
			"SQ_NEW_MATCH",
			{
				matchId: number;
			}
	  >
	| NotificationItem<
			"TO_ADDED_TO_TEAM",
			{
				tournamentId: number;
				tournamentName: string;
				adderUsername: string;
				teamName: string;
				tournamentTeamId: number;
			}
	  >
	| NotificationItem<
			"TO_TEAM_MEMBER_LEFT",
			{
				tournamentId: number;
				tournamentName: string;
				teamName: string;
				leaverUsername: string;
			}
	  >
	| NotificationItem<
			"TO_BRACKET_STARTED",
			{
				tournamentId: number;
				bracketIdx: number;
				bracketName: string;
				tournamentName: string;
			}
	  >
	| NotificationItem<
			"TO_CHECK_IN_OPENED",
			{
				tournamentId: number;
				tournamentName: string;
			}
	  >
	| NotificationItem<
			"TO_TEST_CREATED",
			{
				tournamentId: number;
				tournamentName: string;
			}
	  >
	| NotificationItem<"BADGE_ADDED", { badgeName: string; badgeId: number }>
	| NotificationItem<
			"BADGE_MANAGER_ADDED",
			{ badgeName: string; badgeId: number }
	  >
	| NotificationItem<
			"TROPHY_SUBMITTED",
			{ trophyName: string; submitterUsername: string }
	  >
	| NotificationItem<
			"TROPHY_SUBMISSION_ACCEPTED",
			{ trophyName: string; trophyId: number }
	  >
	| NotificationItem<"TROPHY_SUBMISSION_DECLINED", { trophyName: string }>
	| NotificationItem<
			"PLUS_VOTING_STARTED",
			{
				seasonNth: number;
			}
	  >
	| NotificationItem<"PLUS_SUGGESTION_ADDED", { tier: number }>
	| NotificationItem<
			"TAGGED_TO_ART",
			{ adderUsername: string; adderId: number; artId: number }
	  >
	| NotificationItem<"SEASON_STARTED", { seasonNth: number }>
	| NotificationItem<"SEASON_ENDED", { seasonNth: number }>
	| NotificationItem<
			"SCRIM_NEW_REQUEST",
			{ fromUserId: number; fromUsername: string; scrimPostId: number }
	  >
	| NotificationItem<
			"SCRIM_SCHEDULED",
			{ id: number; opponentTeamName: string }
	  >
	| NotificationItem<"SCRIM_CANCELED", { id: number; opponentTeamName: string }>
	| NotificationItem<
			"SCRIM_STARTING_SOON",
			{ id: number; opponentTeamName: string }
	  >
	| NotificationItem<
			"TO_LEAGUE_TIMES_PROPOSED",
			{ tournamentId: number; matchId: number; opponentTeamName: string }
	  >
	| NotificationItem<
			"TO_LEAGUE_MATCH_SCHEDULED",
			{ tournamentId: number; matchId: number; opponentTeamName: string }
	  >
	| NotificationItem<
			"TO_LEAGUE_MATCH_STARTING_SOON",
			{ tournamentId: number; matchId: number; opponentTeamName: string }
	  >
	| NotificationItem<"TO_MATCH_STATION_ASSIGNED", StationNotificationMeta>
	| NotificationItem<"TO_MATCH_STATION_MOVED", StationNotificationMeta>
	| NotificationItem<"SCRIM_AUTO_DELETED", { at: number }>
	| NotificationItem<"SCRIM_RELISTED", { id: number }>
	| NotificationItem<"COMMISSIONS_CLOSED">
	| NotificationItem<"NO_SCREEN_REENABLE">
	| NotificationItem<
			"FRIEND_REQUEST_RECEIVED",
			{ senderId: number; senderUsername: string }
	  >
	| NotificationItem<
			"TO_LIKE_RECEIVED",
			{
				tournamentId: number;
				tournamentName: string;
				likerUsername: string;
			}
	  >
	| NotificationItem<
			"TO_LIKE_ACCEPTED",
			{
				tournamentId: number;
				tournamentName: string;
				accepterUsername: string;
			}
	  >
	| NotificationItem<
			"TEAM_EVENT_ADDED",
			{
				eventName: string;
				teamName: string;
				teamCustomUrl: string;
			}
	  >
	| NotificationItem<"SCHEDULE_TEAM_REMINDER">
	| NotificationItem<
			"LOBBY_CHECK_IN_OPENED",
			{ lobbyId: number; lobbyName: string }
	  >
	| NotificationItem<"LOBBY_STARTED", { lobbyId: number; lobbyName: string }>
	| NotificationItem<"LOBBY_PROMOTED", { lobbyId: number; lobbyName: string }>
	| NotificationItem<"LOBBY_HOST", { lobbyId: number; lobbyName: string }>
	| NotificationItem<
			"LOBBY_READY_CHECK",
			{ lobbyId: number; lobbyName: string }
	  >
	| NotificationItem<
			"LOBBY_APPLICATION_RECEIVED",
			{ lobbyId: number; lobbyName: string; applicantUsername: string }
	  >
	| NotificationItem<
			"LOBBY_APPLICATION_APPROVED",
			{ lobbyId: number; lobbyName: string }
	  >
	| NotificationItem<
			"CHAT_MENTION",
			{
				roomId: number;
				messageId: number;
				mentionerUsername: string;
				roomUrl: string;
			}
	  >
	| NotificationItem<
			"HELPDESK_REPLY",
			{ postId: number; replierUsername: string }
	  >
	| NotificationItem<
			"HELPDESK_RESOLVED",
			{ postId: number; resolverUsername: string }
	  >
	| NotificationItem<
			"HELPDESK_REQUESTER_REPLY",
			{ postId: number; requesterUsername: string }
	  >
	| NotificationItem<
			"HELPDESK_ADDED",
			{ postId: number; adderUsername: string }
	  >;

type StationNotificationMeta = {
	tournamentId: number;
	matchId: number;
	/** The station's name, with its location note in parentheses when it has one. */
	station: string;
	matchName: string;
	opponentTeamName: string;
};

type NotificationItem<
	T extends string,
	M extends Record<string, number | string> | undefined = undefined,
> = M extends undefined
	? { type: T; pictureUrl?: string }
	: { type: T; meta: M; pictureUrl?: string };
