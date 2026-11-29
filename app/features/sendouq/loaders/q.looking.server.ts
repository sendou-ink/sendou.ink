import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import { requireUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as LobbyRepository from "~/features/lobbies/LobbyRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as ScrimPostRepository from "~/features/scrims/ScrimPostRepository.server";
import * as SQGroupRepository from "~/features/sendouq/SQGroupRepository.server";
import { cachedStreams } from "~/features/sendouq-streams/core/streams.server";
import * as TournamentLFGRepository from "~/features/tournament-lfg/TournamentLFGRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { groupExpiryStatus } from "../core/groups";
import { SendouQ, sqRedirectIfNeeded } from "../core/SendouQ.server";
import { FULL_GROUP_SIZE } from "../q-constants";
import { qLookingSearchParams } from "../q-search-params";

const OTHER_ACTIVITIES_WINDOW_SECONDS = 60 * 60;
const OTHER_ACTIVITIES_LIMIT_PER_KIND = 3;

export const loader = async ({ url }: LoaderFunctionArgs) => {
	const user = requireUser();

	const { preview } = qLookingSearchParams.parse(url);
	const isPreview = preview && user.roles.includes("SUPPORTER");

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
		chatRooms: await RouteChatRooms.resolve(
			user,
			ownGroup && ownGroup.members.length > 1 && ownGroup.chatRoomId !== null
				? [{ roomId: ownGroup.chatRoomId, autoOpen: true }]
				: [],
		),
	};
};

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
