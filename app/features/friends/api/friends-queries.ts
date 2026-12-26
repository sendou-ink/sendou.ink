import { query } from "@solidjs/router";
import * as R from "remeda";
import { requireUser } from "~/features/auth/core/user.server";
import * as ScheduleViews from "~/features/availability/core/ScheduleViews.server";
import * as PresenceStore from "~/features/presence/core/PresenceStore.server";
import { getViewerTimezone } from "~/features/timezone/timezone-context.server";
import type { NoArgsQueryData } from "~/utils/types";
import { userPage } from "~/utils/urls";
import * as FriendRepository from "../FriendRepository.server";
import { friendActivityResolver } from "../friends-utils.server";

export type FriendsPageData = NoArgsQueryData<typeof friendsPage>;

/** The viewer's friends and teammates with what they are up to, and the friend requests sent and received, for `/friends`. */
export const friendsPage = query(async () => {
	"use server";

	const user = requireUser();

	const friendsWithActivity = await FriendRepository.findByUserIdWithActivity(
		user.id,
	);
	const unique = R.uniqueBy(friendsWithActivity, (f) => f.id);

	const pendingRequests = await FriendRepository.findPendingSentRequests(
		user.id,
	);
	const incomingRequests = await FriendRepository.findPendingReceivedRequests(
		user.id,
	);
	const friendIds = unique.map((f) => f.id);
	const resolveActivity = await friendActivityResolver({
		viewerId: user.id,
		friendIds,
	});
	const schedules = await ScheduleViews.friendWeeks({
		userIds: friendIds,
		timezone: getViewerTimezone() ?? "UTC",
		viewerId: user.id,
	});

	const listed = unique.map((row) => {
		const activity = resolveActivity(row);

		return {
			row,
			base: {
				id: row.id,
				username: row.username,
				avatar: row.avatar,
				url: userPage({
					id: row.id,
					customUrl: row.customUrl,
				}),
				subtitle: activity.subtitle,
				badge: activity.badge,
				activityType: activity.type,
				matchId: activity.matchId,
				tournamentId: activity.tournamentId,
				lobbyId: activity.lobbyId,
				stream: activity.stream,
				schedule: schedules.get(row.id) ?? null,
				presence: PresenceStore.statusOf(row.id),
			},
		};
	});

	const friends = listed.flatMap(({ row, base }) =>
		row.friendshipId === null
			? []
			: [
					{
						...base,
						friendshipId: row.friendshipId,
						friendshipCreatedAt: row.friendshipCreatedAt,
						isPinned: Boolean(row.isPinned),
					},
				],
	);

	const teamMembers = listed.flatMap(({ row, base }) =>
		row.friendshipId === null ? [{ ...base, isPinned: false }] : [],
	);

	return {
		friends,
		teamMembers,
		incomingRequests: incomingRequests.map((req) => ({
			id: req.id,
			sender: {
				id: req.senderId,
				username: req.senderUsername,
				avatar: req.senderAvatar,
				url: userPage({
					id: req.senderId,
					customUrl: req.senderCustomUrl,
				}),
			},
		})),
		pendingRequests: pendingRequests.map((req) => ({
			id: req.id,
			createdAt: req.createdAt,
			receiver: {
				id: req.receiverId,
				username: req.receiverUsername,
				avatar: req.receiverAvatar,
				url: userPage({
					id: req.receiverId,
					customUrl: req.receiverCustomUrl,
				}),
			},
		})),
	};
}, "friendsPage");
