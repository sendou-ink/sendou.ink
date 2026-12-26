import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { superRefineAsync } from "~/utils/schema";
import * as FriendRepository from "./FriendRepository.server";
import { sendFriendRequestFormSchema } from "./friends-schemas";

export const sendFriendRequestSchemaServer = v.pipeAsync(
	sendFriendRequestFormSchema,
	superRefineAsync(async (data, ctx) => {
		const user = requireUser();

		if (data.userId === user.id) {
			ctx.addIssue({
				message: "forms:errors.cannotFriendSelf",
				path: ["userId"],
			});
			return;
		}

		// placeholder players can't log in to answer
		if (!(await UserRepository.findLeanById(data.userId))) {
			ctx.addIssue({
				message: "forms:errors.userNotFound",
				path: ["userId"],
			});
			return;
		}

		const existingFriendship = await FriendRepository.findFriendship({
			userOneId: user.id,
			userTwoId: data.userId,
		});
		if (existingFriendship) {
			ctx.addIssue({
				message: "forms:errors.alreadyFriends",
				path: ["userId"],
			});
			return;
		}

		const existingRequest = await FriendRepository.findFriendRequestBetween({
			senderId: user.id,
			receiverId: data.userId,
		});
		if (existingRequest) {
			ctx.addIssue({
				message: "forms:errors.friendRequestExists",
				path: ["userId"],
			});
		}
	}),
);
