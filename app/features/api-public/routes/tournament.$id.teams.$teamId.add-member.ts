import * as v from "valibot";
import { requireUser } from "~/features/auth/core/user.server";
import * as OrganizerTeamActions from "~/features/tournament/core/OrganizerTeamActions.server";
import {
	requireTournamentOrganizer,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import { defineAction } from "~/form/define-action.server";
import { errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentTeamMemberBody } from "../schema";

const paramsSchema = v.object({
	id,
	teamId: id,
});

const bodySchema = publishedBodySchema<TournamentTeamMemberBody>()(
	v.object({
		userId: id,
	}),
);

export const action = defineAction(
	{ params: paramsSchema, body: bodySchema, onInvalidBody: "badRequest" },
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
