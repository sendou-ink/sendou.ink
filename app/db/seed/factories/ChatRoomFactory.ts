import * as ChatRepository from "~/features/chat/ChatRepository.server";
import { defineFactory } from "../core/defineFactory";

/** Creates chat rooms. Owner rows point at these via their `chatRoomId`. */
export const { create } = defineFactory({
	defaults: () => ({
		type: "SQ_MATCH" as const,
		expiresAt: Temporal.Now.instant().add({ hours: 12 }),
	}),
	insert: (args: Parameters<typeof ChatRepository.insertRoom>[0]) =>
		ChatRepository.insertRoom(args),
});
