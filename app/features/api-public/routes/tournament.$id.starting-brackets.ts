import * as v from "valibot";
import * as Seeding from "~/features/tournament-admin/core/Seeding.server";
import {
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { defineAction } from "~/form/define-action.server";
import { successToast } from "~/utils/remix.server";
import { id, idObject } from "~/utils/schema";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentStartingBracketsBody } from "../schema";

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

export const action = defineAction(
	{ params: idObject, body: bodySchema, onInvalidBody: "badRequest" },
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

			successToast("Starting brackets updated");
		}),
);
