import * as v from "valibot";
import * as OrganizerRoster from "~/features/tournament/core/OrganizerRoster";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import * as Registration from "~/features/tournament-admin/core/Registration.server";
import { adminRegistrationFormSchemaServer } from "~/features/tournament-admin/tournament-admin-registration-schemas.server";
import {
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import { existingImage } from "~/form/image-field";
import { fieldErrorsFromIssues, resolveImageFields } from "~/form/parse.server";
import { defineHandler } from "~/modules/resource-routes/resource-route-handler.server";
import { id, idObject } from "~/utils/schema";
import { wrapActionForApi } from "../api-action-wrapper.server";
import { publicApiMiddleware } from "../api-public-middleware.server";
import { publishedBodySchema } from "../published-body-schema";
import type { TournamentUpsertTeamBody } from "../schema";

export const middleware = publicApiMiddleware;

const bodySchema = publishedBodySchema<TournamentUpsertTeamBody>()(
	v.object({
		tournamentTeamId: v.optional(id),
		name: v.optional(
			v.pipe(v.string(), v.maxLength(TOURNAMENT.TEAM_NAME_MAX_LENGTH)),
		),
		teamId: v.optional(id),
		ownerUserId: id,
		members: v.pipe(
			v.array(
				v.object({
					userId: id,
					inGameName: v.optional(v.string()),
				}),
			),
			v.minLength(1),
			v.maxLength(OrganizerRoster.MAX_MEMBERS),
		),
	}),
);

export const POST = defineHandler(
	{ params: idObject, body: bodySchema },
	async ({ params: { id: tournamentId }, body }) => {
		const existingTeam =
			typeof body.tournamentTeamId === "number"
				? (
						await TournamentRepository.findTeamsFullByTournamentId(tournamentId)
					).find((team) => team.id === body.tournamentTeamId)
				: undefined;
		if (typeof body.tournamentTeamId === "number" && !existingTeam) {
			return Response.json(
				{ error: "Invalid tournament team id" },
				{
					status: 400,
				},
			);
		}

		const linkedTeam = typeof body.teamId === "number";
		// the API can't upload logos, so an existing pickup logo is carried over as is
		const logo =
			!linkedTeam && existingTeam
				? existingImage(existingTeam.avatarImgId, existingTeam.pickupAvatarUrl)
				: null;

		return wrapActionForApi(async () => {
			const { tournament, user } = await tournamentFromParams(
				{ id: String(tournamentId) },
				{ for: "action" },
			);
			// not `for: "organizer"`: only this error toast maps to a 400
			requireTournamentOrganizer(tournament, user);

			// the admin registration form's submission, which may not change tournament names
			const schema = adminRegistrationFormSchemaServer({ tournament });
			const parsed = await v.safeParseAsync(schema, {
				tournamentId,
				tournamentTeamId: body.tournamentTeamId,
				linkedTeam,
				pickUpName: body.name ?? null,
				logo,
				teamId: body.teamId ?? null,
				ownerId: String(body.ownerUserId),
				members: body.members.map((member) => ({
					userId: member.userId,
					inGameName: member.inGameName ?? null,
				})),
				// the API can't edit counterpick maps, so the team's existing pool is carried over as is
				mapPool: existingTeam?.mapPool ?? [],
			});
			if (!parsed.success) {
				return { fieldErrors: fieldErrorsFromIssues([...parsed.issues]) };
			}

			await Registration.upsert({
				tournament,
				user,
				data: await resolveImageFields({
					schema,
					data: parsed.output,
					// the team's own logo, or one imported along with a team of another tournament
					isCurrentImgId: TournamentTeamRepository.isPickupAvatarImgId,
				}),
				allowTournamentNameUpdates: false,
			});

			return new Response(null, { status: 200 });
		});
	},
);
