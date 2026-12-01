import type { LoaderFunctionArgs } from "react-router";
import {
	getRealUserId,
	getUser,
	isImpersonating,
	requireUser,
} from "~/features/auth/core/user.server";
import * as ChatCustomImageRepository from "~/features/chat/ChatCustomImageRepository.server";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { isAdmin, isDev, isStaff } from "~/modules/permissions/utils";
import { forbidden } from "~/utils/remix.server";
import { normalizeFriendCode } from "~/utils/schema";
import { adminSearchParams } from "../admin-search-params";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "../core/dev-controls";

export const loader = async ({ request }: LoaderFunctionArgs) => {
	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		const user = requireUser();
		const realUserId = await getRealUserId(request);
		const userToCheck =
			realUserId && realUserId !== user.id ? { id: realUserId } : user;

		if (!isAdmin(userToCheck) && !isStaff(userToCheck) && !isDev(userToCheck)) {
			forbidden();
		}
	}

	const { friendCode, chatCustomImage } = adminSearchParams.parse(request);
	const user = getUser();
	const inbox = user?.roles.includes("STAFF")
		? await HelpdeskInbox.load({ request, user })
		: null;

	return {
		inbox,
		chatRooms: inbox?.chatRooms ?? [],
		isImpersonating: await isImpersonating(request),
		friendCodeSearchUsers: friendCode
			? await UserRepository.findByFriendCode(normalizeFriendCode(friendCode))
			: [],
		chatCustomImage:
			chatCustomImage !== null && user?.roles.includes("STAFF")
				? ((await ChatCustomImageRepository.findByIdWithOwner(
						chatCustomImage,
					)) ?? null)
				: null,
	};
};
