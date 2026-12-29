import { query } from "@solidjs/router";
import { respond } from "@solidjs/web";
import * as R from "remeda";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import { userSkills } from "~/features/mmr/tiered.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as ScrimPostRepository from "~/features/scrims/ScrimPostRepository.server";
import { cachedStreams } from "~/features/sendouq-streams/core/streams.server";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { redirect } from "~/utils/http";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import { groupExpiryStatus } from "../core/groups";
import * as ReadyCheck from "../core/ready-check.server";
import { SendouQ, sqRedirectIfNeeded } from "../core/SendouQ.server";
import { FULL_GROUP_SIZE, TIERS_CACHE_CONTROL } from "../q-constants";
import { qLookingSearchParams } from "../q-search-params";
import { userCanJoinQueueAt } from "../q-utils";
import * as SQGroupRepository from "../SQGroupRepository.server";

const OTHER_ACTIVITIES_WINDOW_SECONDS = 60 * 60;
const OTHER_ACTIVITIES_LIMIT_PER_KIND = 3;

export type SendouQFrontPageData = Awaited<ReturnType<typeof sqFrontPage>>;

export type SendouQLookingData = Awaited<ReturnType<typeof sqLookingGroups>>;

/**
 * The `/q` front page: the season, whether the viewer can join the queue yet and the group of the invite code they
 * followed (`null` when it matches no group). A viewer already in a group is sent to the page of its state, and one
 * in a looking group following another group's invite to the looking page with the joining notice.
 */
export const sqFrontPage = query(async (inviteCode: string | null) => {
	"use server";

	const user = getUser();
	const code = typeof inviteCode === "string" ? inviteCode : null;

	const ownGroup = user ? SendouQ.findOwnGroup(user.id) : undefined;

	if (
		code &&
		ownGroup?.status === "ACTIVE" &&
		!ownGroup.matchId &&
		ownGroup.inviteCode !== code
	) {
		throw redirect(
			qLookingSearchParams.href(SENDOUQ_LOOKING_PAGE, { joining: true }),
		);
	}

	await sqRedirectIfNeeded({
		ownGroup,
		currentLocation: "default",
	});

	const groupInvitedTo =
		code && user ? (SendouQ.findGroupByInviteCode(code) ?? null) : undefined;

	const season = Seasons.current();
	const upcomingSeason = !season ? Seasons.next() : undefined;

	const friendCode = user
		? await UserRepository.findCurrentFriendCodeByUserId(user.id)
		: undefined;

	return {
		season: season ? seasonWithTimestamps(season) : undefined,
		upcomingSeason: upcomingSeason
			? seasonWithTimestamps(upcomingSeason)
			: undefined,
		groupInvitedTo,
		queueJoinStatus:
			user && friendCode ? queueJoinStatusOf(user, friendCode) : null,
	};
}, "sqFrontPage");

/**
 * The `/q/looking` page: the viewer's own group with its likes, suggestions and members that can be kicked, the
 * groups of the pool as the viewer sees them and what else they could play within the hour. `preview` shows a
 * supporter without a group the pool. A viewer whose group is elsewhere (preparing, in a ready check or a match) is
 * sent there.
 */
export const sqLookingGroups = query(async (preview: boolean) => {
	"use server";

	const user = requireUser();
	const isPreview = preview === true && user.roles.includes("SUPPORTER");

	const ownGroup = SendouQ.findOwnGroup(user.id);
	const groups =
		isPreview && !ownGroup
			? SendouQ.previewGroups(user.id)
			: SendouQ.lookingGroups(user.id);

	if (!isPreview) {
		await sqRedirectIfNeeded({
			ownGroup,
			currentLocation: "looking",
		});
	}

	if (ownGroup) {
		await resolveNotifications({
			userIds: [user.id],
			type: "SQ_ADDED_TO_GROUP",
		});
	}

	const groupsToShow =
		ownGroup && groupExpiryStatus(ownGroup.latestActionAt) === "EXPIRED"
			? []
			: groups;

	const cardUserIds = R.unique([
		...(ownGroup?.members ?? []).map((member) => member.id),
		...groupsToShow.flatMap((group) =>
			(group.members ?? []).map((member) => member.id),
		),
	]);

	return {
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: cardUserIds,
		})),
		groups: groupsToShow,
		ownGroup,
		likes: ownGroup
			? await likesWithVisibleReceived(ownGroup.id, groups)
			: {
					given: [],
					received: [],
				},
		suggestions: ownGroup
			? await SQGroupRepository.findAllSuggestionsByGroupId(ownGroup.id)
			: [],
		kickableUserIds: ownGroup
			? await SQGroupRepository.findAllMissedReadyCheckUserIdsByGroupId(
					ownGroup.id,
				)
			: [],
		otherActivities: await otherActivities({
			userId: user.id,
			isFullGroup: ownGroup?.members.length === FULL_GROUP_SIZE,
		}),
		lastUpdated: Date.now(),
		streamsCount: (await cachedStreams()).length,
	};
}, "sqLookingGroups");

/**
 * The chat room the `/q/looking` page surfaces: the viewer's group's, opening on arrival, once it has more than one
 * member. Empty for anyone else: the chat reads it outside the page, where nothing may throw.
 */
export const sqLookingChatRooms = query(async () => {
	"use server";

	const user = getUser();
	if (!user) return [];

	const ownGroup = SendouQ.findOwnGroup(user.id);

	return RouteChatRooms.resolve(
		user,
		ownGroup && ownGroup.members.length > 1 && ownGroup.chatRoomId !== null
			? [{ roomId: ownGroup.chatRoomId, autoOpen: true }]
			: [],
	);
}, "sqLookingChatRooms");

/** The `/q/preparing` page: the viewer's group getting ready before joining the queue. A viewer whose group is elsewhere is sent there. */
export const sqPreparing = query(async () => {
	"use server";

	const user = requireUser();

	const ownGroup = SendouQ.findOwnGroup(user.id);

	await sqRedirectIfNeeded({
		ownGroup,
		currentLocation: "preparing",
	});

	await resolveNotifications({
		userIds: [user.id],
		type: "SQ_ADDED_TO_GROUP",
	});

	return {
		group: ownGroup!,
	};
}, "sqPreparing");

export const friendsForAdding = query(async () => {
	"use server";

	const user = requireUser();

	return SQGroupRepository.findFriendsAndTeammates(user.id);
}, "friendsForAdding");

/**
 * The `/q/ready` page: the viewer's group's ready check, who of the group is ready and how many of the opponents
 * are (who they are is only revealed once the match is created). Asking for it is what resolves a check that ran
 * out of time, sending the viewer back to looking.
 */
export const sqReadyCheck = query(async () => {
	"use server";

	const user = requireUser();

	const ownGroup = SendouQ.findOwnGroup(user.id);

	await sqRedirectIfNeeded({
		ownGroup,
		currentLocation: "ready",
	});

	const readyCheck = await SQGroupRepository.findReadyCheckByGroupId(
		ownGroup!.id,
	);
	if (!readyCheck) throw redirect(SENDOUQ_LOOKING_PAGE);

	if (ReadyCheck.hasExpired(readyCheck)) {
		await ReadyCheck.expire(readyCheck);

		throw redirect(SENDOUQ_LOOKING_PAGE);
	}

	const theirMembers = readyCheck.members.filter(
		(member) => member.groupId !== ownGroup!.id,
	);

	return {
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: ownGroup!.members.map((member) => member.id),
		})),
		group: ownGroup!,
		expiresAt: dateToDatabaseTimestamp(ReadyCheck.expiresAt(readyCheck)),
		readyUserIds: readyCheck.members
			.filter((member) => member.groupId === ownGroup!.id && member.confirmedAt)
			.map((member) => member.userId),
		// who they are is only revealed once the match is created, so they are
		// shown as a count of anonymous members
		theirGroup: {
			memberCount: theirMembers.length,
			readyCount: theirMembers.filter((member) => member.confirmedAt).length,
		},
	};
}, "sqReadyCheck");

/** The SP each tier of the current (or the previous) season takes, for `/tiers`. */
export const sqTiers = query(async () => {
	"use server";

	const season = Seasons.currentOrPrevious();
	const { intervals } = await userSkills(season!.nth);

	return respond(
		{ intervals },
		{ headers: { "Cache-Control": TIERS_CACHE_CONTROL } },
	);
}, "sqTiers");

/** The live streams of SendouQ matches in progress of `/q/streams`, with their streamers' cards. */
export const sqStreams = query(async () => {
	"use server";

	const user = getUser();
	const streams = await cachedStreams();

	return {
		streams,
		/** The viewer avoids Splattercolor Screen, so streams tell whether it can be played in their match. */
		showsScreenLegality: user
			? await MatchProfileRepository.hasNoScreenByUserId(user.id)
			: false,
		...(await UserCardRepository.findAllByUserIds({
			userIds: streams.map((stream) => stream.user.id),
		})),
	};
}, "sqStreams");

/** "NOW" or the timestamp (ms) a fresh account can join at. */
function queueJoinStatusOf(
	...args: Parameters<typeof userCanJoinQueueAt>
): "NOW" | number {
	const canJoinQueueAt = userCanJoinQueueAt(...args);

	return canJoinQueueAt === "NOW" ? "NOW" : canJoinQueueAt.getTime();
}

function seasonWithTimestamps(season: Seasons.ListItem) {
	return {
		...season,
		starts: season.starts.getTime(),
		ends: season.ends.getTime(),
	};
}

/** Lobbies, scrims and tournament LFGs the user could play in now or within the hour instead, scrims only for a full group. */
async function otherActivities({
	userId,
	isFullGroup,
}: {
	userId: number;
	isFullGroup: boolean;
}) {
	const now = databaseTimestampNow();
	const startsBefore = now + OTHER_ACTIVITIES_WINDOW_SECONDS;

	return {
		lobbies: await LobbyRepository.findAllJoinableStartingBefore({
			userId,
			startsBefore,
			limit: OTHER_ACTIVITIES_LIMIT_PER_KIND,
		}),
		scrims: isFullGroup
			? await ScrimPostRepository.findAllOpenStartingBefore({
					userId,
					startsBefore,
					limit: OTHER_ACTIVITIES_LIMIT_PER_KIND,
				})
			: [],
		tournaments: await TournamentLFGRepository.findAllOpenLfgStartingBetween({
			userId,
			startsAfter: now,
			startsBefore,
			limit: OTHER_ACTIVITIES_LIMIT_PER_KIND,
		}),
	};
}

/** Leaves out likes from groups the looking pool hides (e.g. gone stale), matching the header's count. */
async function likesWithVisibleReceived(
	ownGroupId: number,
	groups: Array<{ id: number }>,
) {
	const likes = await SQGroupRepository.findAllLikesByGroupId(ownGroupId);

	return {
		...likes,
		received: likes.received.filter((like) =>
			groups.some((group) => group.id === like.groupId),
		),
	};
}
