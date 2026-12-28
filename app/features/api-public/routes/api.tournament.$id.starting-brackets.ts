import * as v from "valibot";
import * as Seeding from "~/features/tournament-admin/core/Seeding.server";
import {
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { id, idObject } from "~/utils/schema";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publicApiMiddleware } from "../api-public-middleware.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentStartingBracketsBody } from "../schema";

export const middleware = publicApiMiddleware;

const bodySchema = publishedBodySchema<TournamentStartingBracketsBody>()(
	v.object({
		startingBrackets: v.array(
			v.object({
				tournamentTeamId: id,
				startingBracketIdx: v.pipe(v.number(), v.integer(), v.minValue(0)),
			}),
		),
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

			await Seeding.updateStartingBrackets({
				tournament,
				startingBrackets: body.startingBrackets,
			});

			return new Response(null, { status: 200 });
		}),
);
