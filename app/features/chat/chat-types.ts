import type { Tables } from "~/db/tables";
import type { TierName } from "~/features/mmr/mmr-constants";
import type { TournamentStatus } from "~/features/tournament/tournament-urls";
import type { UserCardData } from "~/features/user-card/user-card-types";
import type { MainWeaponId, ModeShort } from "~/modules/in-game-lists/types";
import type { CommonUser } from "~/utils/kysely.server";

export type ChatRoomType =
	| "SQ_GROUP"
	| "SQ_MATCH"
	| "TOURNAMENT_MATCH"
	| "TOURNAMENT_TEAM"
	/** The organizers and streamers producing one of a tournament's broadcasts */
	| "TOURNAMENT_BROADCAST"
	| "SCRIM"
	/** A lobby's common room: everyone signed up */
	| "LOBBY"
	/** One side of a lobby room's current set */
	| "LOBBY_TEAM"
	/** A helpdesk post's thread: its requester and the handlers */
	| "HELPDESK_POST"
	/** A helpdesk post's internal notes, only the handlers see it */
	| "HELPDESK_NOTES";

export type SystemMessageType =
	| "USER_JOINED"
	| "USER_LEFT"
	| "USER_LEFT_LOBBY"
	| "LEAVING_AFTER_SET"
	| "STAYING_AFTER_SET"
	| "HOST_CHANGED"
	| "SET_FORFEITED"
	| "SET_CALLED_OFF"
	| "SCORE_REPORTED"
	| "SCORE_CONFIRMED"
	| "SCORE_DISPUTED"
	| "CANCEL_REPORTED"
	| "CANCEL_CONFIRMED"
	| "CANCEL_REFUSED"
	| "MAP_REPLAYED"
	| "MAP_PICKED"
	| "MAP_BANNED"
	| "MODE_PICKED"
	| "MODE_BANNED"
	| "LEAGUE_TIMES_PROPOSED"
	| "LEAGUE_TIME_PICKED"
	| "LEAGUE_RESCHEDULE_DECLINED"
	| "LEAGUE_TIME_SET_BY_ORGANIZER"
	| "HELPDESK_CREATED"
	| "HELPDESK_ASSIGNED"
	| "HELPDESK_UNASSIGNED"
	| "HELPDESK_RESOLVED"
	| "HELPDESK_CANCELED"
	| "HELPDESK_REOPENED"
	| "HELPDESK_IMAGES_ADDED"
	| "HELPDESK_TOURNAMENT_OVER"
	| "HELPDESK_PARTICIPANT_ADDED"
	| "HELPDESK_PARTICIPANT_REMOVED"
	| "TO_REQUESTED"
	| "TO_REQUEST_TAKEN";

export interface ChatMessageAuthor extends CommonUser {
	pronouns: Tables["User"]["pronouns"];
	chatNameHue: string | null;
}

export interface ChatMessageWithAuthor {
	id: number;
	roomId: number;
	authorUserId: number | null;
	type: SystemMessageType | null;
	contents: string | null;
	publicId: string;
	/** databaseTimestamp */
	createdAt: number;
	author: ChatMessageAuthor | null;
	/** The custom sticker of a message with a `<sticker-<id>>` token, resolved whether its owner deleted it or not. Absent when its id is unknown. */
	customSticker?: MessageCustomImage;
	/** The custom emotes of the message's `<emote-<id>>` tokens, resolved whether their owner deleted them or not. Absent when it has none, an unknown id left out. */
	customEmotes?: MessageCustomImage[];
}

/** A supporter's custom sticker or emote, as their picker lists it. */
export interface CustomChatImage {
	id: number;
	name: string;
	fileName: string;
}

/** A custom sticker or emote as a message shows it: only its id once a moderator removed it (file deleted). */
export type MessageCustomImage =
	| (CustomChatImage & { removed: false })
	| { id: number; removed: true };

/** What a link embed's card shows, for the link kinds whose data is loaded (`linkEmbed` of the chat queries, see `LinkEmbeds`). */
export type LinkEmbedData =
	| { type: "user"; card: UserCardData }
	| {
			type: "tournament";
			name: string;
			logoUrl: string;
			/** databaseTimestamp */
			startsAt: number;
			teamsCount: number;
			status: TournamentStatus;
	  }
	| {
			type: "tournamentTeam";
			name: string;
			logoUrl: string;
			seed: number | null;
			tournamentName: string;
			tournamentStatus: TournamentStatus;
			members: CommonUser[];
	  }
	| {
			type: "tournamentMatch";
			tournamentName: string;
			logoUrl: string;
			roundName: string | null;
			bracketName: string;
			status: TournamentStatus;
			teams: [LinkEmbedMatchTeam, LinkEmbedMatchTeam];
	  }
	| {
			type: "team";
			name: string;
			avatarUrl: string | null;
			members: CommonUser[];
	  }
	| {
			type: "tournamentBracket";
			tournamentName: string;
			logoUrl: string;
			bracketName: string;
			bracketType: Tables["TournamentStage"]["type"];
			/** Sets played out of every set of the bracket (those still waiting for their teams included), byes left out. */
			setsDone: number;
			setsTotal: number;
			status: TournamentStatus;
	  }
	| {
			type: "userSeasons";
			user: CommonUser;
			/** `null` when the user has played no ranked season. */
			season: number | null;
			/** `null` when not ranked in the season (yet). */
			rank: {
				tier: { name: TierName; isPlus: boolean };
				sp: number;
				leaderboardPlacement: number | null;
			} | null;
	  }
	| {
			type: "userResults";
			user: CommonUser;
			results: Array<{
				eventName: string;
				placement: number;
				participantCount: number | null;
				/** databaseTimestamp */
				startsAt: number;
				logoUrl: string | null;
			}>;
	  }
	| {
			type: "organization";
			name: string;
			avatarUrl: string | null;
			nextEvent: {
				name: string;
				tournamentId: number | null;
				tournamentStatus: TournamentStatus | null;
				eventId: number;
				/** databaseTimestamp */
				startsAt: number;
				logoUrl: string;
			} | null;
	  }
	| {
			type: "sendouqMatch";
			matchId: number;
			/** databaseTimestamp */
			createdAt: number;
			status: "ONGOING" | "REPORTED" | "CONFIRMED" | "CANCELED";
			groups: [LinkEmbedSendouQGroup, LinkEmbedSendouQGroup];
	  }
	| {
			type: "scrim";
			/** databaseTimestamp */
			startsAt: number;
			status: "BOOKED" | "PLAYED" | "CANCELED";
			sides: [LinkEmbedScrimSide, LinkEmbedScrimSide];
	  }
	| {
			type: "lobby";
			name: string;
			hostUsername: string;
			label: Tables["Lobby"]["label"];
			modes: ModeShort[];
			/** databaseTimestamp */
			startsAt: number;
			playerCount: number;
			roomSize: number;
			status: TournamentStatus;
	  }
	| {
			type: "article";
			slug: string;
			title: string;
			description: string | null;
			authors: string[];
			/** milliseconds */
			date: number;
	  }
	| {
			type: "vod";
			title: string;
			youtubeId: string;
			/** databaseTimestamp */
			publishedAt: number;
			pov: CommonUser | string | null;
			weapons: MainWeaponId[];
	  }
	| {
			type: "badge";
			displayName: string;
			code: string;
			hue: number | null;
			ownerCount: number;
			author: CommonUser | null;
	  }
	| {
			type: "trophy";
			name: string;
			model: string;
			code: string | null;
			ownerCount: number;
			organizationName: string | null;
	  };

interface LinkEmbedSendouQGroup {
	teamName: string | null;
	members: CommonUser[];
	score: number;
	isWinner: boolean;
}

interface LinkEmbedScrimSide {
	name: string;
	avatarUrl: string | null;
	members: CommonUser[];
}

interface LinkEmbedMatchTeam {
	name: string;
	logoUrl: string | null;
	score: number;
	isWinner: boolean;
}

export interface UnreadDivider {
	unreadCount: number;
	upToMessageId: number;
}

/** A message as held client-side: a persisted row, or an optimistic send awaiting its echo. */
export interface ClientChatMessage extends ChatMessageWithAuthor {
	pending?: boolean;
	failed?: boolean;
}

/** One room of the user's room list as served by `GET /api/chat/rooms`. */
export interface ChatRoomListItem {
	id: number;
	type: ChatRoomType;
	/** Interpolation values for the client-localized room title, keyed per room type. */
	titleParams: Record<string, string>;
	url: string;
	imageUrl: string | null;
	participantUserIds: number[];
	/** The participants as users, for mentioning them and naming them in mentions. */
	participants: CommonUser[];
	/** The sentiment of the viewer's private note on a participant, keyed by user id, for the avatar badges. */
	noteSentimentByUserId: Record<number, Tables["PrivateUserNote"]["sentiment"]>;
	/** Role labels (e.g. "TO", "Stream") shown next to non-participant authors, keyed by user id. */
	labelByUserId: Record<number, string>;
	/** databaseTimestamp */
	expiresAt: number;
	/** Whether the owner's activity has concluded (e.g. the match was finalized). */
	inactive: boolean;
	/** Whether the viewer may post: false for an observer reading a private room, and once the room has expired or closed. */
	canPost: boolean;
	unreadCount: number;
	latestMessageId: number | null;
	/** databaseTimestamp */
	latestMessageAt: number | null;
	/** Whether the viewer could join a voice call in the room when it was listed, until the voice client loads the room. */
	voiceJoinable: boolean;
}

/** A room a route asks to surface to the viewer, resolved into a `RouteChatRoom` by `RouteChatRooms.resolve`. */
export interface RouteChatRoomInput {
	roomId: number;
	/** Whether the room opens for the viewer on arrival, rather than only being listed in the sidebar (staff reading a private group chat). */
	autoOpen: boolean;
	/** Names the room in the sidebar, where its own title can't tell it apart (the two group chats of one match). */
	label?: string;
	/** Whether the page renders the room itself (a helpdesk post's thread): its history comes along as for `autoOpen`, but the sidebar neither opens nor lists it. */
	embedded?: boolean;
}

/** A room the current route surfaces to the viewer, from its `page()` entry's `chatRooms`, arriving with everything the chat opens with. */
export interface RouteChatRoom extends Omit<RouteChatRoomInput, "roomId"> {
	room: ChatRoomListItem;
	/** Latest messages oldest first; `null` for a room only listed, whose history is fetched when opened. */
	messages: ChatMessageWithAuthor[] | null;
}

/** What a `revalidate` broadcast can have changed, see `RevalidateScopes`. */
export type RevalidateScope = "MATCH_RESULTS" | "BRACKET_PROGRESS";
