// twin-of: FakeVoiceCall.tsx@dd86cd18e3c7
import { createEffect, createMemo } from "solid-js";
import { useUser } from "~/features/auth/core/user";
import { eventsClient } from "~/features/events/events-client";
import { voiceClient } from "../voice-client";
import { useVoiceSnapshot } from "../voice-hooks";

/** E2E stand-in for `VoiceCall`: connects at once without Daily, its participants the room's presence. */
export function FakeVoiceCall(props: {
	roomId: number;
	roomUrl: string;
	token: string;
}) {
	const user = useUser();
	const snapshot = useVoiceSnapshot();
	const token = createMemo(() => props.token);
	const presentUserIdsKey = createMemo(() =>
		(snapshot().roomsById.get(props.roomId)?.userIds ?? []).join(","),
	);

	createEffect(token, (currentToken) => {
		voiceClient.registerCallHandle({
			setLocalAudio: () => {},
			ensureMic: async () => true,
			leave: async () => {},
			resumeAudio: () => {},
		});
		voiceClient.markConnected(currentToken);

		return () => voiceClient.registerCallHandle(null);
	});

	createEffect(token, (currentToken) =>
		eventsClient.addEventListener((event) => {
			if (event.kind !== "voiceEjected" || event.token !== currentToken) return;
			void voiceClient.leave("EJECTED");
		}),
	);

	createEffect(
		() => ({ currentUser: user(), userIdsKey: presentUserIdsKey() }),
		({ currentUser, userIdsKey }) => {
			if (!currentUser) return;

			const userIds = new Set([
				currentUser.id,
				...userIdsKey.split(",").filter(Boolean).map(Number),
			]);
			voiceClient.updateParticipants(
				[...userIds].map((userId) => ({
					userId,
					sessionId: String(userId),
					isLocal: userId === currentUser.id,
					audioEnabled: false,
					deafened: false,
				})),
			);
		},
	);

	return null;
}
