import * as v from "valibot";
import * as Seeding from "~/features/tournament-admin/core/Seeding.server";
import {
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { successToast } from "~/utils/remix.server";
import { id, idObject } from "~/utils/schema";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentSeedsBody } from "../schema";

const bodySchema = publishedBodySchema<TournamentSeedsBody>()(
	v.object({
		tournamentTeamIds: v.array(id),
	}),
);

export const POST = defineHandler(
	{ params: idObject, body: bodySchema },
	async ({ params: { id: tournamentId }, body }) =>
		wrapActionForApi(async () => {
			const { tournament, user } = await tournamentFromParams(
				{ id: String(tournamentId) },
				{ for: "action" },
			);
			// not `for: "organizer"`: only this error toast maps to a 400
			requireTournamentOrganizer(tournament, user);

			await Seeding.updateSeeds({ tournament, seeds: body.tournamentTeamIds });

			successToast("Seeds saved successfully");
		}),
);
