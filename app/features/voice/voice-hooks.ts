import * as React from "react";
import type { ChatRoomType } from "~/features/chat/chat-types";
import { useEventStreamCatchUp } from "~/features/events/events-hooks";
import {
	type VoiceRoomState,
	type VoiceSnapshot,
	voiceClient,
} from "./voice-client";

const SERVER_SNAPSHOT: VoiceSnapshot = {
	roomsById: new Map(),
	call: null,
	volumeByUserId: new Map(),
	pendingFeedback: null,
	inputMode: "OPEN_MIC",
};
const getServerSnapshot = () => SERVER_SNAPSHOT;

export function useVoiceSnapshot(): VoiceSnapshot {
	return React.useSyncExternalStore(
		voiceClient.subscribe,
		voiceClient.getSnapshot,
		getServerSnapshot,
	);
}

export function useVoiceRooms(
	rooms: Array<{
		id: number;
		type: ChatRoomType;
	}>,
): Map<number, VoiceRoomState> {
	const snapshot = useVoiceSnapshot();
	const voiceRoomIds = rooms.map((room) => room.id);
	const voiceRoomIdsKey = voiceRoomIds.join(",");

	React.useEffect(() => {
		if (!voiceRoomIdsKey) return;
		for (const roomId of voiceRoomIdsKey.split(",")) {
			void voiceClient.loadRoom(Number(roomId));
		}
	}, [voiceRoomIdsKey]);

	useEventStreamCatchUp({
		enabled: voiceRoomIds.length > 0,
		onCatchUp: () => {
			for (const roomId of voiceRoomIds) void voiceClient.loadRoom(roomId);
		},
	});

	const roomsById = new Map<number, VoiceRoomState>();
	for (const roomId of voiceRoomIds) {
		const room = snapshot.roomsById.get(roomId);
		if (room) roomsById.set(roomId, room);
	}

	return roomsById;
}

/**
 * Moves the user's call into `targetRoomId`, like their team's chat in the current set of a lobby, when it is in one
 * of `roomIds`, like their team chats of the earlier sets. A call in any other room stays put and `null` (e.g. between
 * sets) moves nothing, so joining a room or switching to another stays the user's choice.
 */
export function useVoiceFollow({
	roomIds,
	targetRoomId,
}: {
	roomIds: number[];
	targetRoomId: number | null;
}) {
	const roomIdsKey = roomIds.join(",");

	// syncs the external call with the room the loader says the user belongs in
	React.useEffect(() => {
		if (targetRoomId === null || !roomIdsKey) return;

		void voiceClient.follow({
			roomIds: roomIdsKey.split(",").map(Number),
			targetRoomId,
		});
	}, [roomIdsKey, targetRoomId]);
}
