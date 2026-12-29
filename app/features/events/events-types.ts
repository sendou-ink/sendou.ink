import type {
	ChatMessageWithAuthor,
	RevalidateScope,
} from "~/features/chat/chat-types";
import type {
	PresenceChoice,
	PresenceStatus,
} from "~/features/presence/presence-types";

/** How often the server writes a heartbeat to an open SSE connection, so the client can tell a silently dead one apart. */
export const HEARTBEAT_INTERVAL_MS = 25_000;

export const CHANNEL_PREFIX = {
	user: "user__",
	connection: "connection__",
	chatRoom: "chat-room__",
	tournament: "tournament__",
	tournamentMatch: "match__",
	sqGroup: "sq-group__",
	lobby: "lobby__",
} as const;

export function userChannel(userId: number): string {
	return `${CHANNEL_PREFIX.user}${userId}`;
}

export function connectionChannel(connectionId: string): string {
	return `${CHANNEL_PREFIX.connection}${connectionId}`;
}

export function chatRoomChannel(roomId: number): string {
	return `${CHANNEL_PREFIX.chatRoom}${roomId}`;
}

export type ServerEvent =
	| { kind: "chatMessage"; roomId: number; message: ChatMessageWithAuthor }
	| {
			kind: "revalidate";
			scope?: RevalidateScope;
			/** Each client refetches after a random delay of up to this, so a big audience doesn't all at once */
			spreadMs: number;
			authorUserId?: number;
			/** Browser tab that caused it, see `getSessionId` */
			authorSessionId?: string;
	  }
	| { kind: "notificationsChanged" }
	| { kind: "roomsChanged" }
	/** The user read the room up to the message, in one of their tabs or devices */
	| { kind: "roomRead"; roomId: number; lastSeenMessageId: number }
	| { kind: "statusChanged" }
	| {
			kind: "presenceChanged";
			userId: number;
			status: PresenceStatus;
			/** Only on the event sent to the user themselves. */
			choice?: PresenceChoice;
	  }
	| { kind: "voicePresence"; roomId: number; userIds: number[] }
	/** Only sent by the e2e stand-in of Daily, which has no call connection to end. */
	| { kind: "voiceEjected"; roomId: number; token: string };
