/**
 * Sending and accepting friend requests, shared by `/friends` and the user card. Each keeps the friend request
 * notification of the receiver in step: sent with the request, resolved once it is answered.
 */
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import * as FriendRepository from "../FriendRepository.server";
import { FRIEND } from "../friends-constants";

/**
 * Sends a friend request from `sender` to `receiverId` and notifies the receiver. An error toast when the sender
 * already has the maximum of pending requests. The pair is expected to be checked already (not friends, no request).
 */
export async function send(sender: AuthenticatedUser, receiverId: number) {
	const pendingCount = await FriendRepository.countPendingSentRequests(
		sender.id,
	);
	errorToastIfFalsy(
		pendingCount < FRIEND.MAX_PENDING_REQUESTS,
		"Maximum pending friend requests reached",
	);

	await FriendRepository.insertFriendRequest({
		senderId: sender.id,
		receiverId,
	});

	await notify({
		userIds: [receiverId],
		notification: {
			type: "FRIEND_REQUEST_RECEIVED",
			meta: { senderId: sender.id, senderUsername: sender.username },
		},
	});
}

/** Accepts the friend request `friendRequestId` sent to `receiverId`, doing nothing when there is no such request. */
export async function accept({
	receiverId,
	friendRequestId,
}: {
	receiverId: number;
	friendRequestId: number;
}) {
	const friendRequest = await FriendRepository.findFriendRequestByIdAndReceiver(
		{
			id: friendRequestId,
			receiverId,
		},
	);
	if (!friendRequest) return;

	await FriendRepository.insertFriendship({
		userOneId: receiverId,
		userTwoId: friendRequest.senderId,
		friendRequestId,
	});

	await resolveNotifications({
		userIds: [receiverId],
		type: "FRIEND_REQUEST_RECEIVED",
		meta: { senderId: friendRequest.senderId },
	});
}
