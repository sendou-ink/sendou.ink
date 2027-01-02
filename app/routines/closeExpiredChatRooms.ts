import { monthsAgo } from "~/utils/dates";
import * as ChatRepository from "../features/chat/ChatRepository.server";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

const CLOSE_AFTER_EXPIRY_MONTHS = 1;

export const CloseExpiredChatRoomsRoutine = new Routine({
	name: "CloseExpiredChatRooms",
	func: async () => {
		const deletedCount = await ChatRepository.deleteOrphanedRooms();

		const closedCount = await ChatRepository.closeExpiredRooms(
			monthsAgo(CLOSE_AFTER_EXPIRY_MONTHS),
		);

		logger.info(
			`Closed ${closedCount} expired chat rooms and deleted ${deletedCount} orphaned ones`,
		);
	},
});
