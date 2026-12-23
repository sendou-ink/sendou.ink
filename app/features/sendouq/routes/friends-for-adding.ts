import { requireUser } from "~/features/auth/core/user.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import type { SerializeFrom } from "~/utils/remix";

export type FriendsForAddingResponse = SerializeFrom<typeof GET>;

export const GET = async () => {
	const { id: userId } = requireUser();

	return {
		friendsForAdding: await SQGroupRepository.findFriendsAndTeammates(userId),
	};
};
