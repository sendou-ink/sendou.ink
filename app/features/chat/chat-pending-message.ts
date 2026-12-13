import { databaseTimestampNow } from "~/utils/dates";
import type { ChatMessageAuthor, ClientChatMessage } from "./chat-types";

/** The user as the author of their own optimistic message, before the server resolves their pronouns and name colour. */
export function pendingAuthor(user: {
	id: number;
	username: string;
	customUrl?: string | null;
	avatar?: string | null;
}): ChatMessageAuthor {
	return {
		id: user.id,
		username: user.username,
		customUrl: user.customUrl ?? null,
		avatar: user.avatar ?? null,
		pronouns: null,
		chatNameHue: null,
	};
}

/** A message the user just sent, shown pending until the server has stored it. `roomId` is 0 for a room that doesn't exist yet. */
export function pendingMessage({
	roomId,
	publicId,
	contents,
	author,
}: {
	roomId: number;
	publicId: string;
	contents: string;
	author: ChatMessageAuthor;
}): ClientChatMessage {
	return {
		id: 0,
		roomId,
		authorUserId: author.id,
		type: null,
		contents,
		publicId,
		createdAt: databaseTimestampNow(),
		author,
		pending: true,
	};
}
