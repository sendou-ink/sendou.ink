import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as AvatarAccessoryRepository from "~/features/avatar-accessory/AvatarAccessoryRepository.server";
import * as AvatarAccessory from "~/features/avatar-accessory/core/AvatarAccessory";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { userPageUser } from "~/features/user-page/user-page-context.server";
import { userPage } from "~/utils/urls";

export const loader = async () => {
	const user = requireUser();
	const userToBeEdited = userPageUser();
	if (user.id !== userToBeEdited.id) {
		throw redirect(userPage(userToBeEdited));
	}

	const userProfile = (await UserRepository.findEditableProfileById(user.id))!;

	const availableAccessories = AvatarAccessory.availableAt(new Date());

	return {
		user: userProfile,
		avatarAccessories:
			availableAccessories.length > 0
				? {
						available: availableAccessories,
						...(await AvatarAccessoryRepository.findOwn()),
					}
				: null,
	};
};
