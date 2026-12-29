"use server";

import { reload } from "@solidjs/web";
import * as v from "valibot";
import * as rootQueries from "~/features/layout/api/root-queries";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { defineMutation } from "~/form/mutation.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { logger } from "~/utils/logger";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as AvatarAccessoryRepository from "../AvatarAccessoryRepository.server";
import { wearAvatarAccessorySchema } from "../avatar-accessory-schemas";
import * as AvatarAccessory from "../core/AvatarAccessory";
import {
	deleteAvatarsWithAccessory,
	storeAvatarWithAccessory,
} from "../core/accessory-image.server";

/** Puts an accessory that is in season on the viewer's avatar, or moves the one they wear. */
export const wearAvatarAccessory = defineMutation(
	wearAvatarAccessorySchema,
	async (input, { user }) => {
		const now = new Date();
		errorToastIfFalsy(
			AvatarAccessory.availableAt(now).includes(input.accessory),
			"This accessory is not available right now",
		);

		const { avatar, avatarImgId } = await AvatarAccessoryRepository.findOwn();
		errorToastIfFalsy(
			avatar && avatarImgId,
			"You need an avatar to put an accessory on",
		);

		const placement = AvatarAccessory.clampPlacement(input.placement);
		const fileName = await storeAvatarWithAccessory({
			userId: user.id,
			avatarFileName: avatar,
			accessory: input.accessory,
			placement,
		});

		const replacedFileName = await AvatarAccessoryRepository.upsertOwn({
			accessory: input.accessory,
			placement,
			fileName,
			baseImgId: avatarImgId,
			expiresAt: dateToDatabaseTimestamp(
				AvatarAccessory.expiresAt(input.accessory, now),
			),
		});

		if (replacedFileName) {
			await deleteFiles([replacedFileName]);
		}

		return ownAvatarChanged(user.id);
	},
);

export const takeOffAvatarAccessory = defineMutation(
	v.void(),
	async (_input, { user }) => {
		await deleteFiles(await AvatarAccessoryRepository.deleteOwn());

		return ownAvatarChanged(user.id);
	},
);

function ownAvatarChanged(userId: number) {
	UserCardRepository.clearCachedUserCard(userId);

	return reload({
		revalidate: [
			rootQueries.viewer.key,
			rootQueries.chatRoomList.key,
			userPageQueries.userPageLayout.key,
			userPageQueries.userWidgets.key,
			userPageQueries.userProfileForm.key,
		],
	});
}

async function deleteFiles(fileNames: string[]) {
	try {
		await deleteAvatarsWithAccessory(fileNames);
	} catch (error) {
		logger.error("Failed to delete avatar accessory images", error);
	}
}
