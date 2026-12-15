import * as R from "remeda";
import { SITE_STAFF_IDS } from "~/features/admin/admin-constants";
import * as ChatRoomResolver from "~/features/chat/ChatRoomResolver.server";
import { SITE_HELPDESK_INBOX_CHANNEL } from "~/features/helpdesk/helpdesk-constants";
import { LOBBIES_CHANNEL } from "~/features/lobbies/lobbies-constants";
import { SCRIMS_CHANNEL } from "~/features/scrims/scrims-constants";
import { SENDOUQ_LOOKING_CHANNEL } from "~/features/sendouq/q-constants";
import { hasPermission } from "~/modules/permissions/utils";
import { CHANNEL_PREFIX } from "../events-types";

const PUBLIC_TOPICS = new Set<string>([
	SENDOUQ_LOOKING_CHANNEL,
	SCRIMS_CHANNEL,
	LOBBIES_CHANNEL,
]);
const PUBLIC_TOPIC_PREFIXES = [
	CHANNEL_PREFIX.tournament,
	CHANNEL_PREFIX.tournamentMatch,
	CHANNEL_PREFIX.sqGroup,
	CHANNEL_PREFIX.lobby,
];
const SITE_STAFF_TOPICS = new Set<string>([SITE_HELPDESK_INBOX_CHANNEL]);

/** Whether the user may subscribe their SSE connection to every one of the topics. The `user__` channel is never client-controllable. */
export async function canSubscribeToAll(
	userId: number,
	topics: string[],
): Promise<boolean> {
	const roomIds: number[] = [];

	for (const topic of topics) {
		if (isPublicTopic(topic)) continue;
		if (SITE_STAFF_TOPICS.has(topic)) {
			if (!SITE_STAFF_IDS.includes(userId)) return false;
			continue;
		}

		const roomId = topicToId(topic, CHANNEL_PREFIX.chatRoom);
		if (roomId === null) return false;

		roomIds.push(roomId);
	}

	if (roomIds.length === 0) return true;

	const rooms = await ChatRoomResolver.resolveAll(R.unique(roomIds));
	const roomById = new Map(rooms.map((room) => [room.roomId, room]));

	return roomIds.every((roomId) => {
		const room = roomById.get(roomId);

		return room
			? hasPermission(room, "VIEW", { id: userId }) &&
					ChatRoomResolver.isOpenToUser(room, userId)
			: false;
	});
}

function isPublicTopic(topic: string) {
	return (
		PUBLIC_TOPICS.has(topic) ||
		PUBLIC_TOPIC_PREFIXES.some((prefix) => topic.startsWith(prefix))
	);
}

/** Entity id of a topic with the prefix (e.g. a `chat-room__` topic's room id), null for any other or malformed topic. */
function topicToId(topic: string, prefix: string) {
	if (!topic.startsWith(prefix)) return null;

	const id = Number(topic.slice(prefix.length));
	if (!Number.isInteger(id) || id <= 0) return null;

	return id;
}
