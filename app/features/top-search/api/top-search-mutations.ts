"use server";

import { REVALIDATE_ALL } from "@solidjs/web";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import { defineMutation } from "~/form/mutation.server";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { logger } from "~/utils/logger";
import { id } from "~/utils/schema";
import { errorToastIfFalsy, successToast } from "~/utils/toasts.server";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";
import * as queries from "./top-search-queries";

export const unlinkPlayer = defineMutation(id, async (playerId, { user }) => {
	const placements = notFoundIfNullish(
		await XRankPlacementRepository.findPlacementsByPlayerId(playerId),
	);
	errorToastIfFalsy(
		placements[0].userId === user.id,
		"This player is not linked to you",
		{ revalidate: [queries.topSearchPlayer.key] },
	);

	logger.info("Unlinking player", {
		id: playerId,
		userId: user.id,
	});

	await XRankPlacementRepository.unlinkPlayerByUserId(user.id);
	clearXPLeaderboardCaches();
	UserCardRepository.clearCachedUserCard(user.id);

	await BadgeRepository.syncXPBadges();
	await TrophyRepository.syncSpecialTrophies();
	await XRankPlacementRepository.refreshTenStarWeapons(user.id);
	await BuildRepository.recalculateAllSortValues(user.id);

	// everything, as the badges, trophies, builds and leaderboards change too
	return successToast("Unlink successful", { revalidate: REVALIDATE_ALL });
});
