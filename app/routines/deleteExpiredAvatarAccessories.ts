import * as AvatarAccessoryRepository from "../features/avatar-accessory/AvatarAccessoryRepository.server";
import { deleteAvatarsWithAccessory } from "../features/avatar-accessory/core/accessory-image.server";
import { logger } from "../utils/logger";
import { Routine } from "./routine.server";

export const DeleteExpiredAvatarAccessoriesRoutine = new Routine({
	name: "DeleteExpiredAvatarAccessories",
	func: async () => {
		const fileNames = await AvatarAccessoryRepository.deleteExpired();
		await deleteAvatarsWithAccessory(fileNames);
		logger.info(`Deleted ${fileNames.length} expired avatar accessories`);
	},
});
