import { getUser } from "~/features/auth/core/user.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { cachedStreams } from "../core/streams.server";

export const loader = async () => {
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
};
