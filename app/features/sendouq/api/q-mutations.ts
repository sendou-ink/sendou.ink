"use server";

import { redirect, reload, respond } from "@solidjs/web";
import * as v from "valibot";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { refreshApiTokensCache } from "~/features/api-public/api-public-utils.server";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { chatRoomChannel } from "~/features/events/events-types";
import * as Seasons from "~/features/mmr/core/Seasons";
import { notify } from "~/features/notifications/core/notify.server";
import * as matchQueries from "~/features/sendouq-match/api/q-match-queries";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import * as VoiceEject from "~/features/voice/core/VoiceEject.server";
import {
	defineFormMutation,
	defineMutation,
	refreshedOnConflict,
} from "~/form/mutation.server";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { id, normalizeFriendCode } from "~/utils/schema";
import {
	SENDOUQ_LOOKING_PAGE,
	SENDOUQ_PAGE,
	SENDOUQ_PREPARING_PAGE,
	SENDOUQ_READY_PAGE,
	SUSPENDED_PAGE,
	sendouQMatchPage,
} from "~/utils/urls";
import { canSuggest, groupAfterMorph, isInLookingPool } from "../core/groups";
import { queueJoinBlocker } from "../core/queue-join.server";
import * as ReadyCheck from "../core/ready-check.server";
import {
	refreshSendouQInstance,
	SendouQ,
	type SQOwnGroup,
	sqRedirectIfNeeded,
} from "../core/SendouQ.server";
import {
	FULL_GROUP_SIZE,
	SENDOUQ_LOOKING_CHANNEL,
	sqGroupChannel,
} from "../q-constants";
import {
	addFriendCodeSchema,
	joinQueueSchema,
	updateGroupNoteSchema,
} from "../q-schemas";
import { seasonInitialSkillsExist } from "../q-utils.server";
import * as SQGroupRepository from "../SQGroupRepository.server";
import * as queries from "./q-queries";

const QUEUE_JOIN_BLOCKER_MESSAGES = {
	IN_LOBBY: "Leave the lobby you are in first",
	NO_FRIEND_CODE: "No friend code",
	FRIEND_CODE_TOO_RECENT: "Can't join queue right now",
} as const;

const FRIEND_QUEUE_JOIN_BLOCKER_MESSAGES = {
	IN_LOBBY: "User you are trying to add is in a lobby",
	NO_FRIEND_CODE: "User you are trying to add has no friend code set",
	FRIEND_CODE_TOO_RECENT: "User you are trying to add can't join the queue yet",
} as const;

/** Starts a group of the viewer: a preparing one their friends can be added to, or with `direct` one looking right away. */
export const joinQueue = defineMutation(
	joinQueueSchema,
	async ({ direct }, { user }) =>
		refreshedOnConflict(async () => {
			await sqRedirectIfNeeded({
				ownGroup: SendouQ.findOwnGroup(user.id),
				currentLocation: "default",
			});

			await validateCanJoinQ(user);

			const { chatRoomIdToRevalidate } = await SQGroupRepository.insert({
				status: direct ? "ACTIVE" : "PREPARING",
				userId: user.id,
			});

			if (chatRoomIdToRevalidate) {
				ChatSystemMessage.send({
					channel: chatRoomChannel(chatRoomIdToRevalidate),
				});
			}

			await refreshSendouQInstance();

			ChatSystemMessage.notifyStatusChanged([user.id]);

			// joining directly creates an ACTIVE group that enters the pool (a PREPARING one isn't in it)
			if (direct) {
				ChatSystemMessage.send({ channel: SENDOUQ_LOOKING_CHANNEL });

				return redirect(SENDOUQ_LOOKING_PAGE, {
					revalidate: lookingKeys(),
				});
			}

			return redirect(SENDOUQ_PREPARING_PAGE, {
				revalidate: [queries.sqPreparing.key],
			});
		}, frontPageRefreshed),
);

/** Joins the group of the invite code the viewer followed. */
export const joinGroup = defineMutation(
	v.string(),
	async (inviteCode, { user }) =>
		refreshedOnConflict(async () => {
			await sqRedirectIfNeeded({
				ownGroup: SendouQ.findOwnGroup(user.id),
				currentLocation: "default",
			});

			await validateCanJoinQ(user);

			const groupInvitedTo = SendouQ.findGroupByInviteCode(inviteCode);
			errorToastIfFalsy(
				groupInvitedTo,
				"Invite code doesn't match any active team",
			);

			const { chatRoomIdToRevalidate } = await SQGroupRepository.insertMember(
				groupInvitedTo.id,
				{ userId: user.id },
			);

			if (chatRoomIdToRevalidate) {
				ChatSystemMessage.send({
					channel: chatRoomChannel(chatRoomIdToRevalidate),
				});
			}

			await refreshSendouQInstance();

			ChatSystemMessage.notifyStatusChanged(
				SendouQ.findUncensoredGroupById(groupInvitedTo.id)?.members.map(
					(member) => member.id,
				) ?? [user.id],
			);

			if (groupInvitedTo.status === "PREPARING") {
				// a preparing group isn't in the pool, so only its members (on the preparing page)
				ChatSystemMessage.send({
					channel: sqGroupChannel(groupInvitedTo.id),
				});

				return redirect(SENDOUQ_PREPARING_PAGE, {
					revalidate: [queries.sqPreparing.key],
				});
			}

			// the group's size/suitability changed for the whole pool, its own members included
			ChatSystemMessage.send({ channel: SENDOUQ_LOOKING_CHANNEL });

			return redirect(SENDOUQ_LOOKING_PAGE, { revalidate: lookingKeys() });
		}, frontPageRefreshed),
);

/**
 * Sets the viewer's friend code, which can't be changed afterwards. A code already in use by another account bans
 * the viewer automatically, for staff to sort out. Refreshes the whole page: the code is part of the logged in user
 * every page reads.
 */
export const addFriendCode = defineFormMutation(
	addFriendCodeSchema,
	async (values, { user }) => {
		errorToastIfFalsy(!user.friendCode, "Friend code already set", {
			revalidate: "*",
		});

		const friendCode = normalizeFriendCode(values.friendCode);

		const isTakenFriendCode = (
			await UserRepository.findAllCurrentFriendCodes()
		).has(friendCode);

		await UserRepository.insertFriendCode({
			userId: user.id,
			friendCode,
			submitterUserId: user.id,
		});

		if (isTakenFriendCode) {
			await AdminRepository.banUser({
				userId: user.id,
				banned: 1,
				bannedReason:
					"[automatic ban] This friend code is already in use by some other account. Please contact staff on our Discord helpdesk for resolution including merging accounts.",
				bannedByUserId: null,
			});

			await Bans.refresh();
			await refreshApiTokensCache();

			return redirect(SUSPENDED_PAGE);
		}

		return reload({ revalidate: "*" });
	},
);

/** Takes the viewer's preparing group to the queue, the other members' preparing pages following. */
export const startLooking = defineMutation(v.void(), async (_, { user }) => {
	const ownGroup = SendouQ.findOwnGroup(user.id);
	errorToastIfFalsy(ownGroup, "No group found");
	errorToastIfFalsy(Seasons.current(), "Season is not active");

	return refreshedOnConflict(async () => {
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

		return redirect(SENDOUQ_LOOKING_PAGE, { revalidate: lookingKeys() });
	}, groupPagesRefreshed);
});

/**
 * Adds a friend of the viewer to their group, answering `{ error: "taken" }` when the friend is in a group of their
 * own already.
 */
export const addFriend = defineMutation(id, async (friendId, { user }) => {
	const ownGroup = SendouQ.findOwnGroup(user.id);
	errorToastIfFalsy(ownGroup, "No group found");
	errorToastIfFalsy(Seasons.current(), "Season is not active");

	return refreshedOnConflict(async () => {
		const available = await SQGroupRepository.findActiveGroupMembers();
		if (available.some(({ userId }) => userId === friendId)) {
			return respond({ error: "taken" } as const, { revalidate: [] });
		}

		errorToastIfFalsy(
			(await SQGroupRepository.findFriendsAndTeammates(user.id)).friends.some(
				(friendUser) => friendUser.id === friendId,
			),
			"Not a friend",
		);
		const friend = await UserRepository.findLeanById(friendId);
		errorToastIfFalsy(friend, "User not found");
		const blocker = await queueJoinBlocker(friend);
		if (blocker) errorToast(FRIEND_QUEUE_JOIN_BLOCKER_MESSAGES[blocker]);

		const { chatRoomIdToRevalidate } = await SQGroupRepository.insertMember(
			ownGroup.id,
			{
				userId: friendId,
				addedByUserId: user.id,
			},
		);

		if (chatRoomIdToRevalidate) {
			ChatSystemMessage.send({
				channel: chatRoomChannel(chatRoomIdToRevalidate),
			});
		}

		await refreshSendouQInstance();

		const updatedGroup = SendouQ.findOwnGroup(user.id);
		const updatedMemberIds = updatedGroup
			? updatedGroup.members.map((member) => member.id)
			: [friendId];

		ChatSystemMessage.notifyRoomsChanged(updatedMemberIds);
		ChatSystemMessage.notifyStatusChanged(updatedMemberIds);

		ChatSystemMessage.send({ channel: sqGroupChannel(ownGroup.id) });

		notify({
			userIds: [friendId],
			notification: {
				type: "SQ_ADDED_TO_GROUP",
				meta: {
					adderUsername: user.username,
					groupId: ownGroup.id,
				},
			},
		});

		return groupPagesRefreshed();
	}, groupPagesRefreshed);
});

/** Invites (or challenges, as a full group) the group. */
export const like = defineMutation(id, async (targetGroupId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		await SQGroupRepository.insertLike({
			likerGroupId: ownGroup.id,
			targetGroupId,
			createdByUserId: user.id,
		});

		await refreshSendouQInstance();

		notifyLikeReceived(targetGroupId);
		revalidateGroupTopic(ownGroup.id);
		notifyGroupStatusChanged(ownGroup.id);

		return lookingRefreshed();
	}),
);

/** Points the group out to the viewer's own teammates, unless one of them already invited it. */
export const suggest = defineMutation(id, async (targetGroupId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		if (!canSuggest(ownGroup)) return lookingRefreshed();

		const targetIsInPool = SendouQ.lookingGroups(user.id).some(
			(group) => group.id === targetGroupId,
		);
		if (!targetIsInPool) return lookingRefreshed();

		// a group we already invited needs no pointing out
		const likes = await SQGroupRepository.findAllLikesByGroupId(ownGroup.id);
		if (likes.given.some((givenLike) => givenLike.groupId === targetGroupId)) {
			return lookingRefreshed();
		}

		await SQGroupRepository.insertSuggestion({
			suggesterGroupId: ownGroup.id,
			targetGroupId,
			createdByUserId: user.id,
		});

		revalidateGroupTopic(ownGroup.id);
		notifyGroupStatusChanged(ownGroup.id);

		return lookingRefreshed();
	}),
);

/** Takes back the invitation (or challenge) of the group. */
export const unlike = defineMutation(id, async (targetGroupId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		await SQGroupRepository.deleteLike({
			likerGroupId: ownGroup.id,
			targetGroupId,
		});

		await refreshSendouQInstance();

		revalidateGroupTopic(targetGroupId);
		revalidateGroupTopic(ownGroup.id);
		notifyGroupStatusChanged(ownGroup.id);

		return lookingRefreshed();
	}),
);

/** Merges the viewer's group with the group that invited it. */
export const groupUp = defineMutation(id, async (targetGroupId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		const allLikes =
			await SQGroupRepository.findAllLikesByGroupId(targetGroupId);
		if (
			!allLikes.given.some((givenLike) => givenLike.groupId === ownGroup.id)
		) {
			return lookingRefreshed();
		}

		const theirGroup = SendouQ.findUncensoredGroupById(targetGroupId);
		if (!theirGroup) return lookingRefreshed();

		const { id: survivingGroupId } = groupAfterMorph({
			ourGroup: ownGroup,
			theirGroup,
		});

		const otherGroup = ownGroup.id === survivingGroupId ? theirGroup : ownGroup;

		await SQGroupRepository.morphGroups({
			survivingGroupId,
			otherGroupId: otherGroup.id,
		});
		ejectFromGroupVoice(
			otherGroup,
			otherGroup.members.map((member) => member.id),
		);

		await refreshSendouQInstance();

		const allMemberIds = [...ownGroup.members, ...theirGroup.members].map(
			(member) => member.id,
		);
		// the other group's room died, the merged group lives on in the surviving one
		ChatSystemMessage.notifyRoomsChanged(allMemberIds);
		ChatSystemMessage.notifyStatusChanged(allMemberIds);

		broadcastLookingUpdate();

		return reload({ revalidate: lookingKeys() });
	}),
);

/** Starts the ready check of a match against the full group that challenged the viewer's full group. */
export const matchUp = defineMutation(id, async (targetGroupId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		errorToastIfFalsy(Seasons.current(), "Season is not active");

		const theirGroup = SendouQ.findUncensoredGroupById(targetGroupId);
		if (!theirGroup) return lookingRefreshed();

		const allLikes =
			await SQGroupRepository.findAllLikesByGroupId(targetGroupId);
		if (
			!allLikes.given.some((givenLike) => givenLike.groupId === ownGroup.id)
		) {
			return lookingRefreshed();
		}

		const bothCanPlay = [ownGroup, theirGroup].every(
			(group) => group.members.length === FULL_GROUP_SIZE && !group.matchId,
		);
		if (!bothCanPlay) return lookingRefreshed();

		await ReadyCheck.start({
			ownGroup,
			theirGroup,
			actorUserId: user.id,
		});

		return redirect(SENDOUQ_READY_PAGE, {
			revalidate: [queries.sqReadyCheck.key],
		});
	}),
);

/** Takes the viewer out of their group (out of the queue when alone in it), from whichever page of it they are on. */
export const leaveGroup = defineMutation(v.void(), async (_, { user }) => {
	const ownGroup = SendouQ.findOwnGroup(user.id);
	if (!ownGroup) return frontPageShown();

	return refreshedOnConflict(async () => {
		const { abortedReadyCheckGroupIds, leftUserIds } =
			await SQGroupRepository.leaveGroup(user.id);
		ejectFromGroupVoice(ownGroup, leftUserIds);

		await refreshSendouQInstance();

		// the group that was about to play them is free to look again
		for (const groupId of abortedReadyCheckGroupIds) {
			revalidateGroupTopic(groupId);
		}

		const remainingGroup = SendouQ.findUncensoredGroupById(ownGroup.id);
		if (remainingGroup?.chatRoomId) {
			for (const leftUserId of leftUserIds) {
				ChatSystemMessage.sendPersisted({
					roomId: remainingGroup.chatRoomId,
					type: "USER_LEFT",
					authorUserId: leftUserId,
				});
			}
		}

		const memberIds = ownGroup.members.map((member) => member.id);
		ChatSystemMessage.notifyRoomsChanged(memberIds);
		ChatSystemMessage.notifyStatusChanged(memberIds);

		if (ownGroup.status === "PREPARING") {
			// a preparing group isn't in the pool, so only its members (on the preparing page)
			revalidateGroupTopic(ownGroup.id);
		} else {
			broadcastLookingUpdate();
		}

		return frontPageShown();
	}, groupPagesRefreshed);
});

/** Kicks a member who missed a ready check out of the viewer's group. */
export const kickFromGroup = defineMutation(id, async (userId, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		errorToastIfFalsy(userId !== user.id, "Can't kick yourself");
		errorToastIfFalsy(
			(
				await SQGroupRepository.findAllMissedReadyCheckUserIdsByGroupId(
					ownGroup.id,
				)
			).includes(userId),
			"Only a member who missed a ready check can be kicked",
		);

		const kickedMember = ownGroup.members.find(
			(member) => member.id === userId,
		);

		await SQGroupRepository.leaveGroup(userId, {
			keepQuickAddedMembers: true,
		});
		ejectFromGroupVoice(ownGroup, [userId]);

		await refreshSendouQInstance();

		const groupAfterKick = SendouQ.findUncensoredGroupById(ownGroup.id);
		if (groupAfterKick?.chatRoomId && kickedMember) {
			ChatSystemMessage.sendPersisted({
				roomId: groupAfterKick.chatRoomId,
				type: "USER_LEFT",
				authorUserId: kickedMember.id,
			});
		}

		const memberIds = ownGroup.members.map((member) => member.id);
		ChatSystemMessage.notifyRoomsChanged(memberIds);
		ChatSystemMessage.notifyStatusChanged(memberIds);

		broadcastLookingUpdate();

		return reload({ revalidate: lookingKeys() });
	}),
);

/** Marks the viewer's group as active again, before it expires out of the pool. */
export const refreshGroup = defineMutation(v.void(), async (_, { user }) =>
	inLookingPool(user, async (ownGroup) => {
		await SQGroupRepository.refreshGroup(ownGroup.id);

		await refreshSendouQInstance();

		ChatSystemMessage.notifyStatusChanged(
			ownGroup.members.map((member) => member.id),
		);

		broadcastLookingUpdate();

		return lookingRefreshed();
	}),
);

/** Sets the viewer's note shown to the other groups of the pool. */
export const updateNote = defineFormMutation(
	updateGroupNoteSchema,
	async ({ value }, { user }) =>
		inLookingPool(user, async (ownGroup) => {
			await SQGroupRepository.updateOwnMemberNote({
				groupId: ownGroup.id,
				value,
			});

			await refreshSendouQInstance();

			notifyGroupStatusChanged(ownGroup.id);

			broadcastLookingUpdate();

			return lookingRefreshed();
		}),
);

/**
 * Confirms the viewer as ready to play the ready check's match, which is created once everyone of both groups has.
 * A check that ran out of time sends the viewer back to looking.
 */
export const confirmReady = defineMutation(v.void(), async (_, { user }) => {
	const ownGroup = SendouQ.findOwnGroup(user.id);
	if (!ownGroup) return readyCheckRefreshed();

	// e.g. the ready check was resolved by someone else's request in the meantime
	return refreshedOnConflict(async () => {
		const readyCheck = await SQGroupRepository.findReadyCheckByGroupId(
			ownGroup.id,
		);
		if (!readyCheck) return readyCheckRefreshed();

		if (ReadyCheck.hasExpired(readyCheck)) {
			await ReadyCheck.expire(readyCheck);

			return redirect(SENDOUQ_LOOKING_PAGE, { revalidate: lookingKeys() });
		}

		const matchId = await ReadyCheck.confirm({
			readyCheck,
			userId: user.id,
		});

		if (matchId) {
			return redirect(sendouQMatchPage(matchId), {
				revalidate: [
					matchQueries.sqMatchDetails.key,
					matchQueries.sqMatchReportedWeapons.key,
					matchQueries.sqMatchChatRooms.key,
					queries.sqStreams.key,
				],
			});
		}

		return readyCheckRefreshed();
	}, readyCheckRefreshed);
});

async function validateCanJoinQ(user: AuthenticatedUser) {
	const blocker = await queueJoinBlocker(user);
	if (blocker) errorToast(QUEUE_JOIN_BLOCKER_MESSAGES[blocker]);

	const season = Seasons.current();
	errorToastIfFalsy(season, "Season is not active");
	errorToastIfFalsy(
		await seasonInitialSkillsExist(season.nth),
		"Season's starting powers are not set yet. Please let the staff know on the helpdesk",
	);
}

/**
 * Runs `handler` with the viewer's group when it is in the looking pool. A page out of date (no such group, or a
 * request of another group winning a race) only has the looking page refreshed, its chat room too as the group may
 * have merged into another. When what it was asked to do no longer applies `handler` refreshes just the groups.
 */
async function inLookingPool<T>(
	user: AuthenticatedUser,
	handler: (ownGroup: SQOwnGroup) => Promise<T>,
) {
	const outdated = () => reload({ revalidate: lookingKeys() });

	const ownGroup = SendouQ.findOwnGroup(user.id);
	if (!ownGroup || !isInLookingPool(ownGroup)) return outdated();

	return refreshedOnConflict(() => handler(ownGroup), outdated);
}

function lookingKeys() {
	return [queries.sqLookingGroups.key, queries.sqLookingChatRooms.key];
}

function lookingRefreshed() {
	return reload({ revalidate: [queries.sqLookingGroups.key] });
}

/** The page of the viewer's group refreshed, preparing or looking: the components acting on the group appear on both. */
function groupPagesRefreshed() {
	return reload({
		revalidate: [
			queries.sqPreparing.key,
			queries.sqReadyCheck.key,
			...lookingKeys(),
		],
	});
}

function readyCheckRefreshed() {
	return reload({ revalidate: [queries.sqReadyCheck.key] });
}

function frontPageRefreshed() {
	return reload({ revalidate: [queries.sqFrontPage.key] });
}

function frontPageShown() {
	return redirect(SENDOUQ_PAGE, { revalidate: [queries.sqFrontPage.key] });
}

function broadcastLookingUpdate() {
	ChatSystemMessage.send({ channel: SENDOUQ_LOOKING_CHANNEL });
}

function revalidateGroupTopic(groupId: number) {
	ChatSystemMessage.send({ channel: sqGroupChannel(groupId) });
}

function notifyLikeReceived(groupId: number) {
	ChatSystemMessage.send({
		channel: sqGroupChannel(groupId),
		unthrottled: true,
	});
}

function notifyGroupStatusChanged(groupId: number) {
	ChatSystemMessage.notifyStatusChanged(
		SendouQ.findUncensoredGroupById(groupId)?.members.map(
			(member) => member.id,
		) ?? [],
	);
}

function ejectFromGroupVoice(
	group: { chatRoomId: number | null; members: Array<{ id: number }> },
	userIds: number[],
) {
	if (group.chatRoomId === null) return;

	void VoiceEject.ejectUsers({
		room: {
			roomId: group.chatRoomId,
			participantUserIds: group.members.map((member) => member.id),
		},
		userIds,
	});
}
