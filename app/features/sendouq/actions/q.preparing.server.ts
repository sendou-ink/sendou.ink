import { redirect } from "react-router";
import { requireUser } from "~/features/auth/core/user.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import * as Seasons from "~/features/mmr/core/Seasons";
import { notify } from "~/features/notifications/core/notify.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineAction } from "~/form/define-action.server";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { assertUnreachable } from "~/utils/types";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import { queueJoinBlocker } from "../core/queue-join.server";
import { refreshSendouQInstance, SendouQ } from "../core/SendouQ.server";
import { preparingSchema } from "../q-action-schemas";
import { SENDOUQ_LOOKING_CHANNEL, sqGroupChannel } from "../q-constants";
import { SendouQError } from "../q-utils.server";

const FRIEND_QUEUE_JOIN_BLOCKER_MESSAGES = {
	IN_LOBBY: "User you are trying to add is in a lobby",
	NO_FRIEND_CODE: "User you are trying to add has no friend code set",
	FRIEND_CODE_TOO_RECENT: "User you are trying to add can't join the queue yet",
} as const;

export type SendouQPreparingAction = typeof action;

export const action = defineAction(
	{ body: preparingSchema },
	async ({ body }) => {
		const user = requireUser();

		const ownGroup = SendouQ.findOwnGroup(user.id);
		errorToastIfFalsy(ownGroup, "No group found");

		const season = Seasons.current();
		errorToastIfFalsy(season, "Season is not active");

		try {
			switch (body._action) {
				case "JOIN_QUEUE": {
					await SQGroupRepository.setPreparingGroupAsActive(ownGroup.id);

					await refreshSendouQInstance();

					ChatSystemMessage.notifyStatusChanged(
						ownGroup.members.map((member) => member.id),
					);
					ChatSystemMessage.send([
						{ channel: SENDOUQ_LOOKING_CHANNEL },
						// the other members are still on the preparing page
						{ channel: sqGroupChannel(ownGroup.id) },
					]);

					return redirect(SENDOUQ_LOOKING_PAGE);
				}
				case "ADD_FRIEND": {
					const available = await SQGroupRepository.findActiveGroupMembers();
					if (available.some(({ userId }) => userId === body.id)) {
						return { error: "taken" } as const;
					}

					errorToastIfFalsy(
						(
							await SQGroupRepository.findFriendsAndTeammates(user.id)
						).friends.some((friendUser) => friendUser.id === body.id),
						"Not a friend",
					);
					const friend = await UserRepository.findLeanById(body.id);
					errorToastIfFalsy(friend, "User not found");
					const blocker = await queueJoinBlocker(friend);
					if (blocker) errorToast(FRIEND_QUEUE_JOIN_BLOCKER_MESSAGES[blocker]);

					const { chatRoomIdToRevalidate } =
						await SQGroupRepository.insertMember(ownGroup.id, {
							userId: body.id,
							addedByUserId: user.id,
						});

					if (chatRoomIdToRevalidate) {
						ChatSystemMessage.send({
							channel: chatRoomChannel(chatRoomIdToRevalidate),
						});
					}

					await refreshSendouQInstance();

					const updatedGroup = SendouQ.findOwnGroup(user.id);

					ChatSystemMessage.notifyRoomsChanged(
						updatedGroup
							? updatedGroup.members.map((member) => member.id)
							: [body.id],
					);
					ChatSystemMessage.notifyStatusChanged(
						updatedGroup
							? updatedGroup.members.map((member) => member.id)
							: [body.id],
					);

					ChatSystemMessage.send({ channel: sqGroupChannel(ownGroup.id) });

					notify({
						userIds: [body.id],
						notification: {
							type: "SQ_ADDED_TO_GROUP",
							meta: {
								adderUsername: user.username,
								groupId: ownGroup.id,
							},
						},
					});

					return null;
				}
				default: {
					assertUnreachable(body);
				}
			}
		} catch (error) {
			// expected errors (two requests racing to create/join a group): return null so
			// loaders re-run and the user sees the fresh state instead of an error page
			if (error instanceof SendouQError) {
				return null;
			}

			throw error;
		}
	},
);
