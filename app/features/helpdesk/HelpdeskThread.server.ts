/**
 * A helpdesk post's conversation: its thread with the requester and the handlers' internal notes,
 * both chat rooms the post owns (see the `HELPDESK_POST` and `HELPDESK_NOTES` room types).
 */
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatMessageSend from "~/features/chat/ChatMessageSend.server";
import * as ChatRoomResolver from "~/features/chat/ChatRoomResolver.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import type { SystemMessageType } from "~/features/chat/chat-types";
import { chatRoomChannel } from "~/features/events/events-types";
import * as HelpdeskRepository from "./HelpdeskRepository.server";

type HelpdeskSystemMessageType = Extract<
	SystemMessageType,
	`HELPDESK_${string}`
>;

/**
 * Writes a change of the post's status into its thread as a system line by the current user, and
 * has its requester's chat list refetched: whether the thread is listed, inactive or takes messages
 * follows the status.
 */
export async function announceStatusChange(
	post: { chatRoomId: number | null },
	type: HelpdeskSystemMessageType,
) {
	if (post.chatRoomId === null) return;

	await ChatSystemMessage.sendPersisted({
		roomId: post.chatRoomId,
		type,
		authorUserId: requireUser().id,
	});
	await ChatSystemMessage.notifyRoomsChangedByRoomIds([post.chatRoomId]);
}

/**
 * Opens the post's internal notes with the current user's first note, creating its notes room, and
 * has the post's page refetched for the other handlers so the notes room reaches them.
 */
export async function addFirstNote({
	post,
	contents,
	publicId,
}: {
	post: { id: number; chatRoomId: number | null };
	contents: string;
	publicId: string;
}) {
	const user = requireUser();
	const roomId = await HelpdeskRepository.insertInternalChatRoom(post.id);
	const room = await ChatRoomResolver.requireRoom(roomId, "POST");

	await ChatMessageSend.send({ room, userId: user.id, contents, publicId });

	// the other handlers with the post open aren't subscribed to the new room
	// yet, but they are to the thread
	if (post.chatRoomId !== null) {
		ChatSystemMessage.send({ channel: chatRoomChannel(post.chatRoomId) });
	}
}
