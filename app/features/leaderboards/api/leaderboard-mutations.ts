"use server";

import { reload } from "@solidjs/web";
import * as userSeasonQueries from "~/features/user-page/api/user-season-queries";
import { defineMutation } from "~/form/mutation.server";
import { requireRole } from "~/modules/permissions/guards.server";
import { logger } from "~/utils/logger";
import { clearCachedTeamLeaderboards } from "../core/leaderboards.server";
import * as LeaderboardRepository from "../LeaderboardRepository.server";
import { teamLeaderboardEntrySchema } from "../leaderboards-schemas";
import * as queries from "./leaderboard-queries";

/** Leaves a team out of the placements of a season's team leaderboard, by staff. */
export const skipTeam = defineMutation(
	teamLeaderboardEntrySchema,
	async ({ season, identifier }, { user }) => {
		requireRole("STAFF");

		await LeaderboardRepository.insertTeamSkip({ season, identifier });
		logger.info(
			`Team leaderboard: user ${user.id} skipped team ${identifier} of season ${season}`,
		);

		return teamLeaderboardChanged(season);
	},
);

/** Takes back {@link skipTeam}. */
export const unskipTeam = defineMutation(
	teamLeaderboardEntrySchema,
	async ({ season, identifier }, { user }) => {
		requireRole("STAFF");

		await LeaderboardRepository.deleteTeamSkip({ season, identifier });
		logger.info(
			`Team leaderboard: user ${user.id} unskipped team ${identifier} of season ${season}`,
		);

		return teamLeaderboardChanged(season);
	},
);

function teamLeaderboardChanged(season: number) {
	clearCachedTeamLeaderboards(season);

	return reload({
		revalidate: [
			queries.leaderboard.key,
			userSeasonQueries.seasonSummaryGraphic.key,
		],
	});
}
