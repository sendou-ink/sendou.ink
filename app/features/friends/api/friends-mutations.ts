"use server";

import { reload, respond } from "@solidjs/web";
import * as v from "valibot";
import * as rootQueries from "~/features/layout/api/root-queries";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as sqQueries from "~/features/sendouq/api/q-queries";
import * as userCardFriendshipQueries from "~/features/user-card/api/user-card-friendship-queries";
import * as userPageQueries from "~/features/user-page/api/user-page-queries";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { getFixedTForLanguage } from "~/modules/i18n/i18next.server";
import { errorToast } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as FriendRequests from "../core/FriendRequests.server";
import * as FriendRepository from "../FriendRepository.server";
import { setFriendPinnedSchema } from "../friends-schemas";
import { sendFriendRequestSchemaServer } from "../friends-schemas.server";
import * as queries from "./friends-queries";

/** Sends a friend request to the user picked in the `/friends` form, answering field errors when it can't be sent. */
export const sendFriendRequestForm = defineFormMutation(
	sendFriendRequestSchemaServer,
	async ({ userId }, { user }) => {
		await FriendRequests.send(user, userId);

		return reload({ revalidate: [queries.friendsPage.key] });
	},
);

/** Sends the user a friend request from the viewer (a user card, the feed), answering `true` once sent. */
export const sendFriendRequest = defineMutation(
	id,
	async (userId, { user }) => {
		const parsed = await v.safeParseAsync(sendFriendRequestSchemaServer, {
			userId,
		});
		if (!parsed.success) {
			const t = await getFixedTForLanguage("en-US", ["forms"]);
			errorToast(t(parsed.issues[0].message as never));
		}

		await FriendRequests.send(user, userId);

		return respond(true as const, { revalidate: friendRequestKeys() });
	},
);

/** Takes back a friend request the viewer sent. */
export const cancelFriendRequest = defineMutation(
	id,
	async (friendRequestId, { user }) => {
		const deleted = await FriendRepository.deleteFriendRequest({
			id: friendRequestId,
			senderId: user.id,
		});

		if (deleted) {
			// the receiver no longer has a request to respond to
			await resolveNotifications({
				userIds: [deleted.receiverId],
				type: "FRIEND_REQUEST_RECEIVED",
				meta: { senderId: user.id },
			});
		}

		return reload({ revalidate: [queries.friendsPage.key] });
	},
);

/** Accepts a friend request the user sent to the viewer, answering `true`. */
export const acceptFriendRequest = defineMutation(
	id,
	async (friendRequestId, { user }) => {
		await FriendRequests.accept({ receiverId: user.id, friendRequestId });

		return respond(true as const, {
			revalidate: [
				userCardFriendshipQueries.userCardFriendship.key,
				...friendListKeys(),
			],
		});
	},
);

/** Declines a friend request the user sent to the viewer. */
export const declineFriendRequest = defineMutation(
	id,
	async (friendRequestId, { user }) => {
		const friendRequest =
			await FriendRepository.findFriendRequestByIdAndReceiver({
				id: friendRequestId,
				receiverId: user.id,
			});

		if (friendRequest) {
			await FriendRepository.deleteFriendRequestByReceiver({
				id: friendRequestId,
				receiverId: user.id,
			});

			await resolveNotifications({
				userIds: [user.id],
				type: "FRIEND_REQUEST_RECEIVED",
				meta: { senderId: friendRequest.senderId },
			});
		}

		return reload({ revalidate: [queries.friendsPage.key] });
	},
);

/** Ends one of the viewer's friendships. */
export const deleteFriend = defineMutation(id, async (friendshipId) => {
	await FriendRepository.deleteOwnFriendshipById(friendshipId);

	return reload({ revalidate: friendListKeys() });
});

/** Pins or unpins one of the viewer's friends, a pinned one listed first. */
export const setFriendPinned = defineMutation(
	setFriendPinnedSchema,
	async ({ friendshipId, isPinned }) => {
		await FriendRepository.updateOwnFriendshipPinned({
			friendshipId,
			isPinned,
		});

		return reload({ revalidate: friendListKeys() });
	},
);

// the card reads its friendship again once the call lands, `/friends` lists the requests
function friendRequestKeys() {
	return [
		userCardFriendshipQueries.userCardFriendship.key,
		queries.friendsPage.key,
	];
}

// the sidebar of every page lists the friends too, as do a widget of the user page and the picker of SendouQ group members
function friendListKeys() {
	return [
		queries.friendsPage.key,
		rootQueries.layoutData.key,
		userPageQueries.userWidgets.key,
		sqQueries.friendsForAdding.key,
	];
}
