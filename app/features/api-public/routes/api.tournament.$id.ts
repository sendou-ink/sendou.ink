import { db } from "~/db/sql";
import { requireVisibleTournament } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import type { HandlerArgs } from "~/modules/resource-routes/resource-route-handler.server";
import { databaseTimestampToDate } from "~/utils/dates";
import { notFoundIfNullish, parseParams } from "~/utils/http-errors.server";
import {
	concatUserSubmittedImagePrefix,
	jsonArrayFrom,
} from "~/utils/kysely.server";
import { idObject } from "~/utils/schema";
import { SENDOU_INK_BASE_URL } from "~/utils/urls";
import { publicApiMiddleware } from "../api-public-middleware.server";
import type { GetTournamentResponse } from "../schema";

export const middleware = publicApiMiddleware;

export const GET = async ({ params }: HandlerArgs) => {
	const { id: tournamentId } = parseParams({ params, schema: idObject });
	await requireVisibleTournament(tournamentId);

	const tournament = notFoundIfNullish(
		await db
			.selectFrom("Tournament")
			.innerJoin("CalendarEvent", "CalendarEvent.tournamentId", "Tournament.id")
			.innerJoin(
				"CalendarEventDate",
				"CalendarEventDate.eventId",
				"CalendarEvent.id",
			)
			.select(({ eb }) => [
				"CalendarEvent.name",
				"CalendarEvent.organizationId",
				"CalendarEventDate.startsAt",
				"Tournament.settings",
				"Tournament.isFinalized",
				concatUserSubmittedImagePrefix(
					eb
						.selectFrom("UserSubmittedImage")
						.select("UserSubmittedImage.url")
						.whereRef("CalendarEvent.avatarImgId", "=", "UserSubmittedImage.id")
						.$asScalar(),
				)
					.$castTo<string | null>()
					.as("logoUrl"),
				jsonArrayFrom(
					eb
						.selectFrom("TournamentTeam")
						.leftJoin("TournamentTeamCheckIn", (join) =>
							join
								.onRef(
									"TournamentTeam.id",
									"=",
									"TournamentTeamCheckIn.tournamentTeamId",
								)
								.on("TournamentTeamCheckIn.bracketIdx", "is", null),
						)
						.select(["TournamentTeamCheckIn.checkedInAt"])
						.where("TournamentTeam.tournamentId", "=", tournamentId)
						.where("TournamentTeam.isPlaceholder", "=", 0),
				).as("teams"),
			])
			.where("Tournament.id", "=", tournamentId)
			.executeTakeFirst(),
	);

	const result: GetTournamentResponse = {
		name: tournament.name,
		startTime: databaseTimestampToDate(tournament.startsAt).toISOString(),
		url: `${SENDOU_INK_BASE_URL}${tournamentBracketsPage({ tournamentId })}`,
		logoUrl: tournament.logoUrl,
		teams: {
			checkedInCount: tournament.teams.filter((team) => team.checkedInAt)
				.length,
			registeredCount: tournament.teams.length,
		},
		brackets: tournament.settings.bracketProgression.map((bp) => ({
			name: bp.name,
			type: bp.type,
			sources: bp.sources?.map((source) => ({
				bracketIdx: source.bracketIdx,
				placements: source.placements,
				rest: source.rest,
			})),
			startTime: bp.startTime
				? databaseTimestampToDate(bp.startTime).toISOString()
				: undefined,
			requiresCheckIn: bp.requiresCheckIn,
		})),
		organizationId: tournament.organizationId,
		isFinalized: Boolean(tournament.isFinalized),
	};

	return Response.json(result);
};
