import { requireUser } from "~/features/auth/core/user.server";
import * as Bans from "~/features/ban/core/Bans.server";
import * as HelpdeskPost from "../core/HelpdeskPost";
import * as HelpdeskRepository from "../HelpdeskRepository.server";

export const loader = async () => {
	const user = requireUser();

	return {
		isBanned: Bans.isBanned(user.id),
		blockReason: HelpdeskPost.newPostBlockReason({
			openPostCount: await HelpdeskRepository.countOpenByAuthorId({
				authorId: user.id,
				tournamentId: null,
			}),
			recentPostCount: await HelpdeskRepository.countRecentByAuthorId(user.id),
		}),
	};
};
