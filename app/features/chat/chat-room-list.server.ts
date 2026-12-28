import * as R from "remeda";
import type { Tables } from "~/db/tables";
import * as PrivateUserNoteRepository from "~/features/sendouq/PrivateUserNoteRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as VoiceJoin from "~/features/voice/core/VoiceJoin.server";
import { hasPermission } from "~/modules/permissions/utils";
import type { CommonUser } from "~/utils/kysely.server";
import * as ChatRepository from "./ChatRepository.server";
import * as ChatRoomResolver from "./ChatRoomResolver.server";
import type { ChatRoomListItem } from "./chat-types";

type MessageStats = Awaited<
	ReturnType<typeof ChatRepository.findMessageStatsByRoomIds>
>[number];

/** The user's open rooms as the chat sidebar lists them, with unread counts; the `chatRoomList` query's first snapshot and the `GET /api/chat/rooms` refetch alike. */
export async function resolveRoomList(user: {
	id: number;
}): Promise<ChatRoomListItem[]> {
	return roomListItems(await ChatRoomResolver.findAllByUserId(user.id), user);
}

/** Resolved rooms as the chat client lists them for the user, with unread stats and participants, in the order given. */
export async function roomListItems(
	rooms: ChatRoomResolver.ResolvedRoom[],
	user: { id: number },
): Promise<ChatRoomListItem[]> {
	const messageStats = await ChatRepository.findMessageStatsByRoomIds(
		user.id,
		rooms.map((room) => room.roomId),
	);
	const participantsById = await findParticipantsById(rooms);
	const noteSentiments =
		await PrivateUserNoteRepository.findSentimentsByTargetIds({
			authorId: user.id,
			targetIds: [...participantsById.keys()],
		});
	const statsByRoomId = new Map(messageStats.map((row) => [row.roomId, row]));
	const voiceJoinableRoomIds = await VoiceJoin.joinableRoomIds(rooms, user.id);

	return rooms.map((room) =>
		roomListItem(room, {
			stats: statsByRoomId.get(room.roomId),
			participantsById,
			noteSentiments,
			user,
			voiceJoinable: voiceJoinableRoomIds.has(room.roomId),
		}),
	);
}

async function findParticipantsById(rooms: ChatRoomResolver.ResolvedRoom[]) {
	const participants = await UserRepository.findAllByIds(
		R.unique(rooms.flatMap((room) => room.participantUserIds)),
	);

	return new Map(participants.map((user) => [user.id, user]));
}

function roomListItem(
	room: ChatRoomResolver.ResolvedRoom,
	{
		stats,
		participantsById,
		noteSentiments,
		user,
		voiceJoinable,
	}: {
		stats: MessageStats | undefined;
		participantsById: Map<number, CommonUser>;
		noteSentiments: Map<number, Tables["PrivateUserNote"]["sentiment"]>;
		user: { id: number };
		voiceJoinable: boolean;
	},
): ChatRoomListItem {
	return {
		id: room.roomId,
		type: room.type,
		titleParams: room.titleParams,
		url: room.url,
		imageUrl: room.imageUrl,
		participantUserIds: room.participantUserIds,
		participants: room.participantUserIds.flatMap((userId) => {
			const participant = participantsById.get(userId);
			return participant ? [participant] : [];
		}),
		noteSentimentByUserId: Object.fromEntries(
			room.participantUserIds.flatMap((userId) => {
				const sentiment = noteSentiments.get(userId);
				return sentiment ? [[userId, sentiment]] : [];
			}),
		),
		labelByUserId: room.labelByUserId,
		expiresAt: room.expiresAt,
		inactive: room.inactive,
		canPost: hasPermission(room, "POST", user),
		unreadCount: stats?.unreadCount ?? 0,
		latestMessageId: stats?.latestMessageId ?? null,
		latestMessageAt: stats?.latestMessageCreatedAt ?? null,
		voiceJoinable,
	};
}
