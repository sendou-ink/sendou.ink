"use server";

import { redirect, reload } from "@solidjs/web";
import { add, sub } from "date-fns";
import type * as v from "valibot";
import * as associationQueries from "~/features/associations/api/association-queries";
import * as Visibility from "~/features/associations/core/Visibility";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as Bans from "~/features/ban/core/Bans.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import { getMemberRoleType } from "~/features/team/team-utils";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import {
	databaseTimestampNow,
	databaseTimestampToDate,
	dateToDatabaseTimestamp,
} from "~/utils/dates";
import {
	ConcurrentModificationError,
	DuplicateEntryError,
} from "~/utils/errors";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { errorToast, errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { toDBBoolean } from "~/utils/sql";
import { scrimsPage } from "~/utils/urls";
import * as Scrim from "../core/Scrim";
import * as ScrimPickupRosterRepository from "../ScrimPickupRosterRepository.server";
import * as ScrimPostRepository from "../ScrimPostRepository.server";
import {
	LUTI_DIVS,
	RANGE_END_MINUTES,
	type RangeEndOption,
	SCRIM,
	SCRIMS_CHANNEL,
} from "../scrims-constants";
import {
	type fromSchema,
	newRequestSchema,
	scrimsFiltersSchema,
	scrimsNewFormSchema,
} from "../scrims-schemas";
import type { LutiDiv } from "../scrims-types";
import { requestStarts, serializeLutiDiv } from "../scrims-utils";
import * as queries from "./scrim-post-queries";

// the viewer's posts, requests and booked scrims are listed among their upcoming events
const POSTS_CHANGED_KEYS = [
	queries.scrimPosts.key,
	// an association can't be deleted while posts are limited to it
	associationQueries.ownAssociations.key,
	...OWN_EVENTS_KEYS,
];

/** For the errors telling that a post or request changed meanwhile. */
const PAGE_OUT_OF_DATE = { revalidate: [queries.scrimPosts.key] };

/** Lists the post of the new post form, a team's or a pick-up's, and goes to the scrims page. */
export const createPost = defineFormMutation(
	scrimsNewFormSchema,
	async (post, { user }) => {
		if (post.from.mode === "PICKUP") {
			const pickupUserError = await validatePickup(post.from.users, user.id);
			if (pickupUserError) {
				return fieldErrors({ from: pickupUserError.error });
			}
		}

		if (post.mapsTournamentId) {
			await requireVisibleTournament(post.mapsTournamentId);
		}

		const rangeEndDate = post.rangeEnd
			? resolveRangeEndToDate(post.at, post.rangeEnd)
			: null;

		const resolvedDivs = post.divs ? resolveDivs(post.divs) : null;

		await ScrimPostRepository.insert({
			startsAt: dateToDatabaseTimestamp(post.at),
			rangeEndsAt: rangeEndDate ? dateToDatabaseTimestamp(rangeEndDate) : null,
			maxDiv: resolvedDivs?.[0] ? serializeLutiDiv(resolvedDivs[0]) : null,
			minDiv: resolvedDivs?.[1] ? serializeLutiDiv(resolvedDivs[1]) : null,
			text: post.postText,
			managedByAnyone: post.managedByAnyone,
			maps:
				post.maps === "NO_PREFERENCE" || post.maps === "TOURNAMENT"
					? null
					: post.maps,
			mapsTournamentId: post.mapsTournamentId,
			isScheduledForFuture:
				post.at >
				// 10 minutes is an arbitrary threshold
				add(new Date(), {
					minutes: 10,
				}),
			visibility: Visibility.fromForm(post),
			teamId: post.from.mode === "TEAM" ? post.from.teamId : null,
			users: (
				await usersListForPost({ authorId: user.id, from: post.from })
			).map((userId) => ({
				userId,
				isOwner: toDBBoolean(user.id === userId),
			})),
		});

		if (post.from.mode === "PICKUP") {
			await ScrimPickupRosterRepository.upsertOwn(post.from.users);
		}

		ChatSystemMessage.send({ channel: SCRIMS_CHANNEL });

		return redirect(scrimsPage(), {
			revalidate: [...POSTS_CHANGED_KEYS, queries.scrimPostForm.key],
		});
	},
);

/** Deletes one of the viewer's posts nobody has been accepted to yet. */
export const deletePost = defineMutation(id, async (scrimPostId) => {
	const post = await findPost(scrimPostId);
	requirePermission(post, "DELETE_POST");

	errorToastIfFalsy(
		!Scrim.isAccepted(post),
		"Can't delete an accepted scrim, cancel it instead",
	);

	await ScrimPostRepository.deleteById(post.id);

	// requests to the deleted post can no longer be accepted
	await resolveNotifications({
		userIds: post.users.filter((u) => u.isOwner).map((u) => u.id),
		type: "SCRIM_NEW_REQUEST",
		meta: { scrimPostId: post.id },
	});

	return postsChanged();
});

/** Requests to play the post's scrim, as a team of the viewer or a pick-up they put together. */
export const requestScrim = defineFormMutation(
	newRequestSchema,
	async (request, { user }) => {
		const post = await findPost(request.scrimPostId);
		errorToastIfFalsy(
			!Scrim.isParticipating(post, user.id),
			"You are already part of this scrim",
			PAGE_OUT_OF_DATE,
		);

		if (request.from.mode === "PICKUP") {
			const pickupUserError = await validatePickup(request.from.users, user.id);
			if (pickupUserError) {
				return fieldErrors({ from: pickupUserError.error });
			}
		}

		if (post.rangeEndsAt && !request.at) {
			return fieldErrors({ at: "Please select a time for the scrim" });
		}

		if (post.rangeEndsAt && request.at) {
			const validStarts = requestStarts({
				post,
				now: databaseTimestampNow() - SCRIM.REQUEST_START_GRACE_SECONDS,
			});

			if (!validStarts.includes(dateToDatabaseTimestamp(request.at))) {
				return fieldErrors(
					{
						at: "Selected time is not available anymore, please pick another one",
					},
					PAGE_OUT_OF_DATE,
				);
			}
		}

		try {
			await ScrimPostRepository.insertRequest({
				scrimPostId: request.scrimPostId,
				teamId: request.from.mode === "TEAM" ? request.from.teamId : null,
				message: request.message,
				startsAt:
					post.rangeEndsAt && request.at
						? dateToDatabaseTimestamp(request.at)
						: null,
				users: (
					await usersListForPost({ authorId: user.id, from: request.from })
				).map((userId) => ({
					userId,
					isOwner: toDBBoolean(user.id === userId),
				})),
			});
		} catch (error) {
			if (error instanceof DuplicateEntryError) {
				errorToast(
					"Your team has already requested this scrim",
					PAGE_OUT_OF_DATE,
				);
			}
			throw error;
		}

		notify({
			userIds: post.users
				.filter((postUser) => postUser.isOwner)
				.map((postUser) => postUser.id),
			notification: {
				type: "SCRIM_NEW_REQUEST",
				meta: {
					fromUserId: user.id,
					fromUsername: user.username,
					scrimPostId: post.id,
				},
			},
		});

		return postsChanged();
	},
);

/**
 * Accepts a request to one of the viewer's posts, booking the scrim. The other pending posts and requests of its
 * players around the same time are withdrawn: they can't play both.
 */
export const acceptRequest = defineMutation(
	id,
	async (scrimPostRequestId, { user }) => {
		const { post, request: scrimRequest } =
			await findRequest(scrimPostRequestId);
		requirePermission(post, "MANAGE_REQUESTS");

		errorToastIfFalsy(
			!scrimRequest.isAccepted,
			"Request is already accepted",
			PAGE_OUT_OF_DATE,
		);

		try {
			await ScrimPostRepository.acceptRequest(scrimPostRequestId);
		} catch (error) {
			if (error instanceof ConcurrentModificationError) {
				errorToast(
					"Another request for this scrim was already accepted by someone else",
					PAGE_OUT_OF_DATE,
				);
			}
			throw error;
		}

		// accepting one request settles the post, the rest can no longer be accepted
		await resolveNotifications({
			userIds: post.users.filter((u) => u.isOwner).map((u) => u.id),
			type: "SCRIM_NEW_REQUEST",
			meta: { scrimPostId: post.id },
		});

		const fullPost = await ScrimPostRepository.findById(post.id);

		const postTeamName = Scrim.sideDisplayName(post);
		const requestTeamName = Scrim.sideDisplayName(scrimRequest);

		notify({
			userIds: post.users.map((m) => m.id),
			defaultSeenUserIds: [user.id],
			notification: {
				type: "SCRIM_SCHEDULED",
				meta: { id: post.id, opponentTeamName: requestTeamName },
			},
		});

		notify({
			userIds: scrimRequest.users.map((m) => m.id),
			defaultSeenUserIds: [user.id],
			notification: {
				type: "SCRIM_SCHEDULED",
				meta: { id: post.id, opponentTeamName: postTeamName },
			},
		});

		if (fullPost) {
			// accepting the request is what creates the scrim's chat room
			ChatSystemMessage.notifyRoomsChanged(
				Scrim.participantIdsListFromAccepted(fullPost),
			);

			try {
				await withdrawOverlappingScrims({
					post: fullPost,
					actorId: user.id,
				});
			} catch (error) {
				logger.error("Failed to auto-cancel overlapping scrims", error);
			}
		}

		return postsChanged();
	},
);

/** Withdraws one of the viewer's requests not accepted yet. */
export const cancelRequest = defineMutation(id, async (scrimPostRequestId) => {
	const { post, request: scrimRequest } = await findRequest(scrimPostRequestId);
	requirePermission(scrimRequest, "CANCEL");

	errorToastIfFalsy(
		!scrimRequest.isAccepted,
		"Can't cancel an accepted request",
	);

	await ScrimPostRepository.deleteRequest(scrimPostRequestId);

	const requestOwner = scrimRequest.users.find((u) => u.isOwner);
	if (requestOwner) {
		await resolveNotifications({
			userIds: post.users.filter((u) => u.isOwner).map((u) => u.id),
			type: "SCRIM_NEW_REQUEST",
			meta: {
				scrimPostId: post.id,
				fromUserId: requestOwner.id,
			},
		});
	}

	return postsChanged();
});

/** Saves the filters as the ones the scrims page starts from for the viewer, and goes to it to show them. */
export const saveFiltersAsDefault = defineMutation(
	scrimsFiltersSchema,
	async (filters) => {
		await UserRepository.updateOwnPreferences({
			defaultScrimsFilters: filters,
		});

		return redirect(scrimsPage(), { revalidate: [queries.scrimFilters.key] });
	},
);

/** What a change to the posts answers with: the posts refreshed, and the others on the scrims page told. */
function postsChanged() {
	ChatSystemMessage.send({ channel: SCRIMS_CHANNEL });

	return reload({ revalidate: POSTS_CHANGED_KEYS });
}

async function findPost(postId: number) {
	const posts = await ScrimPostRepository.findAllRelevant();
	const post = posts.find((candidate) => candidate.id === postId);

	errorToastIfFalsy(post, "Post not found", PAGE_OUT_OF_DATE);

	return post;
}

async function findRequest(requestId: number) {
	const posts = await ScrimPostRepository.findAllRelevant();
	const post = posts.find((candidate) =>
		candidate.requests.some((postRequest) => postRequest.id === requestId),
	);
	const request = post?.requests.find(
		(candidate) => candidate.id === requestId,
	);

	errorToastIfFalsy(post && request, "Request not found", PAGE_OUT_OF_DATE);

	return { post, request };
}

async function withdrawOverlappingScrims({
	post,
	actorId,
}: {
	post: NonNullable<Awaited<ReturnType<typeof ScrimPostRepository.findById>>>;
	actorId: number;
}) {
	const bookedAt = databaseTimestampToDate(post.startsAt);
	const startTime = dateToDatabaseTimestamp(
		sub(bookedAt, { hours: SCRIM.AUTO_CANCEL_WINDOW_HOURS }),
	);
	const endTime = dateToDatabaseTimestamp(
		add(bookedAt, { hours: SCRIM.AUTO_CANCEL_WINDOW_HOURS }),
	);

	const { posts, requestIds } =
		await ScrimPostRepository.findPendingOverlapsForUsers({
			userIds: Scrim.participantIdsListFromAccepted(post),
			startTime,
			endTime,
			excludePostId: post.id,
		});

	for (const requestId of requestIds) {
		await ScrimPostRepository.deleteRequest(requestId);
	}

	for (const removed of posts) {
		await ScrimPostRepository.deleteById(removed.id);
		notify({
			userIds: removed.memberIds,
			defaultSeenUserIds: [actorId],
			notification: {
				type: "SCRIM_AUTO_DELETED",
				meta: { at: removed.startsAt },
			},
		});
		await resolveNotifications({
			userIds: removed.memberIds,
			type: "SCRIM_NEW_REQUEST",
			meta: { scrimPostId: removed.id },
		});
	}
}

async function usersListForPost({
	from,
	authorId,
}: {
	from: v.InferOutput<typeof fromSchema>;
	authorId: number;
}) {
	if (from.mode === "PICKUP") {
		return [authorId, ...from.users];
	}

	const teamId = from.teamId;
	const team = (
		await TeamRepository.findAllByMemberUserId(authorId, { withMembers: true })
	).find((candidate) => candidate.id === teamId);
	errorToastIfFalsy(team, "User is not a member of this team");

	const filteredMembers = team.members.filter(
		(member) => getMemberRoleType(member) !== "OTHER",
	);

	// falls back to everyone when too few members have a playing role
	const result = (
		filteredMembers.length >= SCRIM.MIN_MEMBERS_PER_TEAM
			? filteredMembers
			: team.members
	).map((member) => member.id);

	if (result.length < SCRIM.MIN_MEMBERS_PER_TEAM) {
		errorToast("Your team does not have enough members (4) to scrim");
	}

	// the author is included even with an excluded role
	return result.includes(authorId) ? result : [authorId, ...result];
}

/** Validates that a pickup roster can be put together by the author. */
async function validatePickup(userIds: number[], authorId: number) {
	if (userIds.includes(authorId)) {
		return { error: "Don't add yourself to the pickup member list" };
	}

	const friendsError = await validatePickupFriends(userIds, authorId);
	if (friendsError) {
		return friendsError;
	}

	const unbannedError = await validatePickupAllUnbanned(userIds);
	if (unbannedError) {
		return unbannedError;
	}

	return null;
}

async function validatePickupFriends(userIds: number[], authorId: number) {
	const unconsentingUsers: string[] = [];

	const friendsData = await SQGroupRepository.findFriendsAndTeammates(authorId);

	for (const userId of userIds) {
		const user = await UserRepository.findLeanById(userId);
		invariant(user, "User not found");

		if (
			user.preferences?.disallowScrimPickupsFromUntrusted &&
			!friendsData.friends.some((friend) => friend.id === userId)
		) {
			unconsentingUsers.push(user.username);
		}
	}

	return unconsentingUsers.length === 0
		? null
		: {
				error: `Following users don't allow non-friends to add: ${unconsentingUsers.join(", ")}. Ask them to add you as a friend.`,
			};
}

async function validatePickupAllUnbanned(userIds: number[]) {
	const bannedUsers = userIds.filter((userId) => Bans.isBanned(userId));

	return bannedUsers.length === 0
		? null
		: {
				error: "Pickup includes banned users.",
			};
}

function resolveRangeEndToDate(
	startDate: Date,
	rangeEnd: RangeEndOption,
): Date {
	return add(startDate, { minutes: RANGE_END_MINUTES[rangeEnd] });
}

function resolveDivs(
	divs: [LutiDiv | null, LutiDiv | null],
): [LutiDiv | null, LutiDiv | null] {
	const [max, min] = divs;
	if (!max || !min) return divs;

	const maxIndex = LUTI_DIVS.indexOf(max);
	const minIndex = LUTI_DIVS.indexOf(min);

	if (minIndex < maxIndex) {
		return [min, max];
	}
	return divs;
}
