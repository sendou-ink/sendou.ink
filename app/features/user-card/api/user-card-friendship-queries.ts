import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import * as FriendRepository from "~/features/friends/FriendRepository.server";
import { badRequest } from "~/utils/http-errors.server";
import { id } from "~/utils/schema";
import type { UserCardFriendship } from "../user-card-types";

const NO_FRIENDSHIP: UserCardFriendship = {
	isFriend: false,
	sentFriendRequest: false,
	incomingFriendRequestId: null,
	mutualFriends: [],
};

const readUserCardFriendship = async (
	targetUserId: number,
	withMutualFriends: boolean,
): Promise<UserCardFriendship> => {
	"use server";
	if (!v.is(id, targetUserId) || typeof withMutualFriends !== "boolean") {
		badRequest();
	}

	const viewer = getUser();
	if (!viewer) return NO_FRIENDSHIP;

	const friendship = await FriendRepository.findFriendship({
		userOneId: viewer.id,
		userTwoId: targetUserId,
	});
	const pendingRequest = await FriendRepository.findFriendRequestBetween({
		senderId: viewer.id,
		receiverId: targetUserId,
	});
	const mutualFriends = withMutualFriends
		? await FriendRepository.findMutualFriends({
				loggedInUserId: viewer.id,
				targetUserId,
			})
		: [];

	return {
		isFriend: Boolean(friendship),
		sentFriendRequest: pendingRequest?.senderId === viewer.id,
		incomingFriendRequestId:
			pendingRequest && pendingRequest.senderId !== viewer.id
				? pendingRequest.id
				: null,
		mutualFriends,
	};
};

/**
 * The viewer's friendship with the user of a card, loaded when the card opens. Empty without a logged-in viewer;
 * mutual friends only `withMutualFriends`, skipping that query otherwise.
 */
export const userCardFriendship = query(
	readUserCardFriendship,
	"userCardFriendship",
);

/** The server function of {@link userCardFriendship}, which the ban check lets a banned user call. */
export const USER_CARD_FRIENDSHIP_FUNCTION = readUserCardFriendship;
