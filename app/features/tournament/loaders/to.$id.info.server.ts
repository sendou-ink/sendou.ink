import type { LoaderFunctionArgs } from "react-router";
import * as TournamentDuration from "~/features/availability/core/TournamentDuration.server";
import * as TrophyMacro from "~/features/tournament/core/TrophyMacro";
import * as SavedCalendarEventRepository from "~/features/tournament/SavedCalendarEventRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { tournamentFromParams } from "~/features/tournament-bracket/core/Tournament.server";
import * as TrophyRepository from "~/features/trophies/TrophyRepository.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { logger } from "~/utils/logger";

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{
			for: "view",
		},
	);

	const { description, trophyId } =
		await TournamentRepository.findDescriptionById(tournamentId);
	const trophyModel =
		trophyId !== null && description && TrophyMacro.isUsedIn(description)
			? await TrophyRepository.findModelById(trophyId)
			: null;
	const endsAt =
		(await estimatedEnd(tournament)?.catch((error) => {
			logger.error("Failed to estimate the tournament's end", error);
			return null;
		})) ?? null;

	if (!user) {
		return { isSaved: false, description, trophyModel, endsAt };
	}

	return {
		isSaved: await SavedCalendarEventRepository.isSaved({
			userId: user.id,
			tournamentId,
		}),
		description,
		trophyModel,
		endsAt,
	};
};

function estimatedEnd(tournament: Tournament) {
	if (tournament.isLeague) return null;
	if (tournament.ctx.startsAt <= new Date()) return null;
	const isMultiSession = tournament.ctx.settings.bracketProgression.some(
		(bracket) => bracket.startTime,
	);
	if (isMultiSession) return null;

	return TournamentDuration.estimatedEndsAt({
		name: tournament.ctx.name,
		organizationId: tournament.ctx.organization?.id ?? null,
		startsAt: dateToDatabaseTimestamp(tournament.ctx.startsAt),
		minMembersPerTeam: tournament.minMembersPerTeam,
		bracketTypes: tournament.ctx.settings.bracketProgression.map(
			(bracket) => bracket.type,
		),
		teamCount: tournament.ctx.teams.length,
	});
}
