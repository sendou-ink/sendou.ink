import { type LoaderFunctionArgs, redirect } from "react-router";
import { getUser } from "~/features/auth/core/user.server";
import * as Seasons from "~/features/mmr/core/Seasons";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { SENDOUQ_LOOKING_PAGE } from "~/utils/urls";
import { SendouQ, sqRedirectIfNeeded } from "../core/SendouQ.server";
import { qLookingSearchParams, qSearchParams } from "../q-search-params";
import { userCanJoinQueueAt } from "../q-utils";

export const loader = async ({ url }: LoaderFunctionArgs) => {
	const user = getUser();

	const { join: code } = qSearchParams.parse(url);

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
};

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
