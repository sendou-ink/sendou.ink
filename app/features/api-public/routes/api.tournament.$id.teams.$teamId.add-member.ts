import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as OrganizerTeamActions from "~/features/tournament/core/OrganizerTeamActions.server";
import {
	requireTournamentOrganizer,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { id } from "~/utils/schema";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publicApiMiddleware } from "../api-public-middleware.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentTeamMemberBody } from "../schema";

export const middleware = publicApiMiddleware;

const paramsSchema = v.object({
	id,
	teamId: id,
});

const bodySchema = publishedBodySchema<TournamentTeamMemberBody>()(
	v.object({
		userId: id,
	}),
);

export const POST = defineHandler(
	{ params: paramsSchema, body: bodySchema },
	async ({ params: { id: tournamentId, teamId }, body: { userId } }) =>
		wrapActionForApi(async () => {
			const user = requireUser();
			const tournament = await tournamentFromDB(tournamentId);
			requireTournamentOrganizer(tournament, user);

			const team = tournament.teamById(teamId);
			errorToastIfFalsy(team, "Invalid team id");

			await OrganizerTeamActions.addMember({
				tournament,
				team,
				userId,
				organizer: user,
			});

			return null;
		}),
);
