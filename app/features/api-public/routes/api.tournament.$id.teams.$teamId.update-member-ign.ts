import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import {
	clearTournamentDataCache,
	requireTournamentOrganizer,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import { inGameNameIsValid } from "~/features/user-page/in-game-name";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { id } from "~/utils/schema";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publicApiMiddleware } from "../api-public-middleware.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentUpdateMemberIgnBody } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	id,
	teamId: id,
});

const bodySchema = publishedBodySchema<TournamentUpdateMemberIgnBody>()(
	v.object({
		userId: id,
		inGameName: v.pipe(v.string(), v.check(inGameNameIsValid)),
	}),
);

export const POST = defineHandler(
	{ params: paramsSchema, body: bodySchema },
	async ({
		params: { id: tournamentId, teamId },
		body: { userId, inGameName },
	}) =>
		wrapActionForApi(async () => {
			const user = requireUser();
			const tournament = await tournamentFromDB(tournamentId);
			requireTournamentOrganizer(tournament, user);

			const team = tournament.teamById(teamId);
			errorToastIfFalsy(team, "Invalid team id");
			errorToastIfFalsy(
				team.memberUserIds.includes(userId),
				"User not in team",
			);

			await TournamentTeamRepository.updateMemberInGameName({
				userId,
				inGameName,
				tournamentTeamId: team.id,
			});

			clearTournamentDataCache(tournamentId);

			return null;
		}),
);
