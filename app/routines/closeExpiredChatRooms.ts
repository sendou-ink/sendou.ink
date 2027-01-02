import * as ChatRepository from "../features/chat/ChatRepository.server";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

const CLOSE_AFTER_EXPIRY_MONTHS = 1;

export const CloseExpiredChatRoomsRoutine = new Routine({
	name: "CloseExpiredChatRooms",
	func: async () => {
		const deletedCount = await ChatRepository.deleteOrphanedRooms();

		const closedCount = await ChatRepository.closeExpiredRooms(
			Temporal.Now.zonedDateTimeISO("UTC")
				.subtract({ months: CLOSE_AFTER_EXPIRY_MONTHS })
				.toInstant(),
		);

		logger.info(
			`Closed ${closedCount} expired chat rooms and deleted ${deletedCount} orphaned ones`,
		);
	},
});
