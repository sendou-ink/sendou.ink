// twin-of: MessagesContext.ts@912088b0b69c
import { type Accessor, createContext } from "solid-js";
import type { CommonUser } from "~/utils/kysely.server";
import type { ClientChatMessage } from "../chat-types";

/** What a chat's messages read from the chat they are rendered in; values that change are accessors. */
export const MessagesContext = createContext<{
	usersById: Accessor<Map<number, CommonUser>>;
	ownUserId: Accessor<number | null>;
	messagesById: Accessor<Map<number, ClientChatMessage>>;
	onReply: Accessor<((message: ClientChatMessage) => void) | null>;
	replyingToMessageId: Accessor<number | null>;
	onJumpToMessage: (messageId: number) => void;
}>({
	usersById: () => new Map(),
	ownUserId: () => null,
	messagesById: () => new Map(),
	onReply: () => null,
	replyingToMessageId: () => null,
	onJumpToMessage: () => {},
});
