import { requireUser } from "~/features/auth/core/user.server";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as BuildRepository from "~/features/builds/BuildRepository.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { clearXPLeaderboardCaches } from "~/features/user-page/core/widgets/utils.server";
import { defineAction } from "~/form/define-action.server";
import { logger } from "~/utils/logger";
import {
	errorToastIfFalsy,
	notFoundIfNullish,
	successToast,
} from "~/utils/remix.server";
import { idObject } from "~/utils/schema";
import * as XRankPlacementRepository from "../XRankPlacementRepository.server";

export const action = defineAction(
	{ params: idObject },
	async ({ params: { id } }) => {
		const user = requireUser();

		const placements = notFoundIfNullish(
			await XRankPlacementRepository.findPlacementsByPlayerId(id),
		);
		errorToastIfFalsy(
			placements[0].userId === user.id,
			"This player is not linked to you",
		);

		logger.info("Unlinking player", {
			id,
			userId: user.id,
		});

		await XRankPlacementRepository.unlinkPlayerByUserId(user.id);
		clearXPLeaderboardCaches();

		await BadgeRepository.syncXPBadges();
		await TrophyRepository.syncSpecialTrophies();
		await XRankPlacementRepository.refreshTenStarWeapons(user.id);
		await BuildRepository.recalculateAllSortValues(user.id);

		successToast("Unlink successful");
	},
);
