/**
 * Sending a user's chat message: storing it, publishing it live and notifying the users it mentions.
 * The chat messages route and features that open a room with its first message share it.
 */
import * as EventBus from "~/features/events/core/EventBus.server";
import { chatRoomChannel, userChannel } from "~/features/events/events-types";
import { badRequestIfFalsy } from "~/utils/http-errors.server";
import { invariant } from "~/utils/invariant";
import * as ChatMentionNotification from "./ChatMentionNotification.server";
import * as ChatRepository from "./ChatRepository.server";
import type * as ChatRoomResolver from "./ChatRoomResolver.server";

/**
 * Stores the user's message in the room and publishes it to the room's participants and channel,
 * returning it with its author. The caller checks the user may post in the room. A retried send
 * (same `publicId`) returns the stored message.
 * @throws {Response} 400 if the `publicId` is already another room's or user's message.
 */
export async function send({
	room,
	userId,
	contents,
	publicId,
}: {
	room: ChatRoomResolver.ResolvedRoom;
	userId: number;
	contents: string;
	publicId: string;
}) {
	const inserted = await ChatRepository.insertMessage({
		roomId: room.roomId,
		authorUserId: userId,
		contents,
		publicId,
	});
	// a publicId clash with another room's or user's message is not a retry of
	// this send, and echoing the clashing row would leak it
	badRequestIfFalsy(
		inserted.roomId === room.roomId && inserted.authorUserId === userId
			? inserted
			: null,
	);

	// the sender has the room open, so their own message never counts as unread
	// on their other devices
	await ChatRepository.upsertReadIndicator({
		userId,
		roomId: room.roomId,
		lastSeenMessageId: inserted.id,
	});

	const message = await ChatRepository.findMessageById(inserted.id);
	invariant(message, "inserted chat message not found");

	EventBus.publish(
		[...room.participantUserIds.map(userChannel), chatRoomChannel(room.roomId)],
		{ kind: "chatMessage", roomId: room.roomId, message },
	);
	await ChatMentionNotification.notifyMentioned({ room, message });

	return message;
}
