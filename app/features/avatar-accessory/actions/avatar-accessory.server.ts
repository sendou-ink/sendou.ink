import { requireUser } from "~/features/auth/core/user.server";
import { defineAction } from "~/form/define-action.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { logger } from "~/utils/logger";
import { errorToastIfFalsy } from "~/utils/remix.server";
import * as AvatarAccessoryRepository from "../AvatarAccessoryRepository.server";
import { avatarAccessoryActionSchema } from "../avatar-accessory-schemas";
import * as AvatarAccessory from "../core/AvatarAccessory";
import {
	deleteAvatarsWithAccessory,
	storeAvatarWithAccessory,
} from "../core/accessory-image.server";

export const action = defineAction(
	{ body: avatarAccessoryActionSchema },
	async ({ body }) => {
		const user = requireUser();

		switch (body._action) {
			case "WEAR": {
				const now = new Date();
				errorToastIfFalsy(
					AvatarAccessory.availableAt(now).includes(body.accessory),
					"This accessory is not available right now",
				);

				const { avatar, avatarImgId } =
					await AvatarAccessoryRepository.findOwn();
				errorToastIfFalsy(
					avatar && avatarImgId,
					"You need an avatar to put an accessory on",
				);

				const placement = AvatarAccessory.clampPlacement(body.placement);
				const fileName = await storeAvatarWithAccessory({
					userId: user.id,
					avatarFileName: avatar,
					accessory: body.accessory,
					placement,
				});

				const replacedFileName = await AvatarAccessoryRepository.upsertOwn({
					accessory: body.accessory,
					placement,
					fileName,
					baseImgId: avatarImgId,
					expiresAt: dateToDatabaseTimestamp(
						AvatarAccessory.expiresAt(body.accessory, now),
					),
				});

				if (replacedFileName) {
					await deleteFiles([replacedFileName]);
				}
				break;
			}
			case "TAKE_OFF": {
				await deleteFiles(await AvatarAccessoryRepository.deleteOwn());
				break;
			}
		}

		return null;
	},
);

async function deleteFiles(fileNames: string[]) {
	try {
		await deleteAvatarsWithAccessory(fileNames);
	} catch (error) {
		logger.error("Failed to delete avatar accessory images", error);
	}
}
