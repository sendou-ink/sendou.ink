// twin-of: voice-hooks.ts@af8d5789abfe
import { type Accessor, createEffect, createMemo } from "solid-js";
import type { ChatRoomType } from "~/features/chat/chat-types";
import { useEventStreamCatchUp } from "~/features/events/events-hooks";
import { useExternalStore } from "~/hooks/useExternalStore";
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

export function useVoiceSnapshot(): Accessor<VoiceSnapshot> {
	return useExternalStore(
		voiceClient.subscribe,
		voiceClient.getSnapshot,
		getServerSnapshot,
	);
}

export function useVoiceRooms(
	rooms: Accessor<
		Array<{
			id: number;
			type: ChatRoomType;
		}>
	>,
): Accessor<Map<number, VoiceRoomState>> {
	const snapshot = useVoiceSnapshot();
	const voiceRoomIds = () => rooms().map((room) => room.id);
	const voiceRoomIdsKey = createMemo(() => voiceRoomIds().join(","));

	createEffect(voiceRoomIdsKey, (key) => {
		if (!key) return;
		for (const roomId of key.split(",")) {
			void voiceClient.loadRoom(Number(roomId));
		}
	});

	useEventStreamCatchUp({
		enabled: () => voiceRoomIdsKey() !== "",
		onCatchUp: () => {
			for (const roomId of voiceRoomIds()) void voiceClient.loadRoom(roomId);
		},
	});

	return createMemo(() => {
		const roomsById = new Map<number, VoiceRoomState>();
		for (const roomId of voiceRoomIds()) {
			const room = snapshot().roomsById.get(roomId);
			if (room) roomsById.set(roomId, room);
		}

		return roomsById;
	});
}

/**
 * Moves the user's call into `targetRoomId`, like their team's chat in the current set of a lobby, when it is in one
 * of `roomIds`, like their team chats of the earlier sets. A call in any other room stays put and `null` (e.g. between
 * sets) moves nothing, so joining a room or switching to another stays the user's choice.
 */
export function useVoiceFollow(
	options: Accessor<{
		roomIds: number[];
		targetRoomId: number | null;
	}>,
) {
	const roomIdsKey = createMemo(() => options().roomIds.join(","));
	const targetRoomId = createMemo(() => options().targetRoomId);

	// syncs the external call with the room the loader says the user belongs in
	createEffect(
		() => ({ key: roomIdsKey(), target: targetRoomId() }),
		({ key, target }) => {
			if (target === null || !key) return;

			void voiceClient.follow({
				roomIds: key.split(",").map(Number),
				targetRoomId: target,
			});
		},
	);
}
