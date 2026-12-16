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
import { hasPermission } from "~/modules/permissions/utils";
import * as HelpdeskInbox from "./HelpdeskInbox.server";
import * as HelpdeskNotifications from "./HelpdeskNotifications.server";
import * as HelpdeskRepository from "./HelpdeskRepository.server";

type HelpdeskSystemMessageType = Extract<
	SystemMessageType,
	`HELPDESK_${string}`
>;

/**
 * Writes a change of the post (of its status, or images added) into its thread as a system line by the current user, and
 * has its requester's chat list and its inbox refetched: whether the thread is listed, inactive or
 * takes messages follows the status.
 */
export async function announceStatusChange(
	post: { chatRoomId: number | null; tournamentId: number | null },
	type: HelpdeskSystemMessageType,
) {
	HelpdeskInbox.notifyChanged(post);
	if (post.chatRoomId === null) return;

	await ChatSystemMessage.sendPersisted({
		roomId: post.chatRoomId,
		type,
		authorUserId: requireUser().id,
	});
	await ChatSystemMessage.notifyRoomsChangedByRoomIds([post.chatRoomId]);
}

/**
 * Closes the requests a tournament left unresolved as it was finalized by the current user: nobody
 * handles them anymore, and an unresolved one would stay in the chat list of its requester and
 * their team. Each thread tells why it was closed, and nobody is notified.
 */
export async function closeAllOfFinalizedTournament(tournamentId: number) {
	const posts = await HelpdeskRepository.resolveAllByTournamentId(tournamentId);
	if (posts.length === 0) return;

	HelpdeskInbox.notifyChanged({ tournamentId });

	const roomIds = posts
		.map((post) => post.chatRoomId)
		.filter((roomId) => roomId !== null);
	for (const roomId of roomIds) {
		await ChatSystemMessage.sendPersisted({
			roomId,
			type: "HELPDESK_TOURNAMENT_OVER",
			authorUserId: requireUser().id,
		});
	}
	await ChatSystemMessage.notifyRoomsChangedByRoomIds(roomIds);
}

/**
 * Follows up a message the user sent in a helpdesk room: the inbox refetches, and in the post's
 * thread a handler's reply assigns an unassigned post to them and notifies the requesters, while a
 * requester's (or their teammate's) reply notifies the assignee. The post's author is always its
 * requester, also when they are one of its handlers.
 */
export async function afterMessage(
	room: ChatRoomResolver.ResolvedRoom,
	author: { id: number; username: string; avatar: string | null },
) {
	if (room.type !== "HELPDESK_POST" && room.type !== "HELPDESK_NOTES") return;

	const [owner] = await HelpdeskRepository.findAllByChatRoomIds(
		[room.roomId],
		room.type === "HELPDESK_POST" ? "chatRoomId" : "internalChatRoomId",
	);
	if (!owner) return;

	HelpdeskInbox.notifyChanged(owner);
	if (room.type !== "HELPDESK_POST") return;

	const post = await HelpdeskRepository.findById(owner.id);
	if (!post) return;

	// a handler writing in their own request writes as its requester
	if (post.authorId === author.id || !hasPermission(post, "ANSWER", author)) {
		// site staff may also write in a tournament post's thread, without handling it
		if (room.participantUserIds.includes(author.id)) {
			await HelpdeskNotifications.notifyRequesterReplied({
				post,
				requester: author,
			});
		}
		return;
	}

	const assigned = await HelpdeskRepository.assign({
		id: post.id,
		userId: author.id,
		onlyIfUnassigned: true,
	});
	if (assigned) await announceStatusChange(post, "HELPDESK_ASSIGNED");

	await HelpdeskNotifications.notifyHandlerReplied({
		postId: post.id,
		requesterIds: room.participantUserIds,
		replier: author,
	});
}

/**
 * Adds the user to the post's thread as the current user, who handles it: they read and write in it like
 * its requester from then on. The thread says who was added, the user is notified and their chat list
 * gets the thread. Nothing happens when they were added already.
 */
export async function addParticipant({
	post,
	userId,
}: {
	post: { id: number; chatRoomId: number | null; tournamentId: number | null };
	userId: number;
}) {
	const added = await HelpdeskRepository.insertParticipant({
		postId: post.id,
		userId,
	});
	if (!added) return;

	await announceParticipantChange({
		post,
		userId,
		type: "HELPDESK_PARTICIPANT_ADDED",
	});
	await HelpdeskNotifications.notifyAdded({
		postId: post.id,
		userId,
		adder: requireUser(),
	});
}

/** Takes a user a handler added out of the post's thread, the thread saying so and their chat list dropping it. */
export async function removeParticipant({
	post,
	userId,
}: {
	post: { id: number; chatRoomId: number | null; tournamentId: number | null };
	userId: number;
}) {
	const removed = await HelpdeskRepository.deleteParticipant({
		postId: post.id,
		userId,
	});
	if (!removed) return;

	await announceParticipantChange({
		post,
		userId,
		type: "HELPDESK_PARTICIPANT_REMOVED",
	});
	ChatSystemMessage.notifyRoomsChanged([userId]);
	await HelpdeskNotifications.resolveForViewer({ postId: post.id, userId });
}

/** Follows up the user reading a helpdesk thread: their notifications about its post are seen. */
export async function afterRead(
	room: ChatRoomResolver.ResolvedRoom,
	userId: number,
) {
	if (room.type !== "HELPDESK_POST") return;

	const [owner] = await HelpdeskRepository.findAllByChatRoomIds(
		[room.roomId],
		"chatRoomId",
	);
	if (!owner) return;

	await HelpdeskNotifications.resolveForViewer({ postId: owner.id, userId });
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
	post: { id: number; chatRoomId: number | null; tournamentId: number | null };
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
	HelpdeskInbox.notifyChanged(post);
}

async function announceParticipantChange({
	post,
	userId,
	type,
}: {
	post: { chatRoomId: number | null; tournamentId: number | null };
	userId: number;
	type: "HELPDESK_PARTICIPANT_ADDED" | "HELPDESK_PARTICIPANT_REMOVED";
}) {
	HelpdeskInbox.notifyChanged(post);
	if (post.chatRoomId === null) return;

	await ChatSystemMessage.sendPersisted({
		roomId: post.chatRoomId,
		type,
		authorUserId: userId,
	});
	await ChatSystemMessage.notifyRoomsChangedByRoomIds([post.chatRoomId]);
}
