import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	tournamentDataCached,
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentTeamPageParamsSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { invariant } from "~/utils/invariant";
import type { SerializeFrom } from "~/utils/remix";
import { notFound, parseParams } from "~/utils/remix.server";
import * as Standings from "../core/Standings";
import { type AllRoundsItem, tournamentTeamSets } from "../core/sets.server";
import * as TournamentTeamRepository from "../TournamentTeamRepository.server";

export type TournamentTeamLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { tid: tournamentTeamId } = parseParams({
		params,
		schema: tournamentTeamPageParamsSchema,
	});

	const {
		tournament: fullTournament,
		tournamentId,
		user,
	} = await tournamentFromParams(params, { for: "view" });
	const { data, ctx } = await tournamentDataCached(tournamentId);

	const team = (await tournamentTeamsFullCached({ tournamentId, user })).find(
		(t) => t.id === tournamentTeamId,
	);
	const tournamentHasStarted = data.stage.length > 0;
	if (!team || (tournamentHasStarted && team.checkIns.length === 0)) {
		notFound();
	}

	const setHistory =
		await TournamentMatchRepository.findByTournamentTeamId(tournamentTeamId);
	const allRounds: AllRoundsItem[] = data.round.map((round) => {
		const stage = data.stage.find((s) => s.id === round.stageId);
		invariant(stage, "Stage not found for round");
		invariant(stage.name, "Stage from the database is missing a name");

		return {
			stageId: stage.id,
			stageName: stage.name,
			stageType: stage.type,
			roundNumber: round.number,
			section: round.section,
		};
	});

	const sets = tournamentTeamSets({ sets: setHistory, allRounds });
	const standingsResult = Standings.tournamentStandings(fullTournament);
	const overallStandings = Standings.flattenStandings(standingsResult);
	const undergroundBracketIdx = fullTournament.bracketsMeta.find(
		(bracket) => bracket.isUnderground,
	)?.idx;

	return {
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: R.unique([
				...team.members.map((member) => member.userId),
				...sets.flatMap((set) =>
					set.opponent.roster.map((opponent) => opponent.id),
				),
			]),
		})),
		tournamentTeamId,
		team,
		// the invite link of the add sub popover, only the team's own captain gets it
		subInviteCode: canAddSubs(fullTournament, tournamentTeamId, user)
			? await TournamentTeamRepository.findInviteCodeById(tournamentTeamId)
			: null,
		activePlayers:
			sets.length > 0
				? fullTournament.participatedPlayerUserIdsByTeamId(tournamentTeamId)
				: undefined,
		tournamentName: ctx.name,
		sets: sets.map((set) => ({
			...set,
			// the layout ships no bracket match data, so the names can't be derived in the view
			matchContextNames: fullTournament.matchContextNamesById(
				set.tournamentMatchId,
			),
		})),
		record:
			Standings.recordByTeamId(fullTournament).get(tournamentTeamId) ?? null,
		participatedUsersCount: fullTournament.participatedUserIds?.size ?? 0,
		division:
			standingsResult.type !== "single"
				? (standingsResult.standings.find((div) =>
						div.standings.some(
							(standing) => standing.team.id === tournamentTeamId,
						),
					)?.div ?? null)
				: null,
		placement: overallStandings.find(
			(standing) => standing.team.id === tournamentTeamId,
		)?.placement,
		undergroundPlacement:
			typeof undergroundBracketIdx === "number"
				? fullTournament
						.bracketByIdx(undergroundBracketIdx)
						?.standings.find(
							(standing) => standing.team.id === tournamentTeamId,
						)?.placement
				: undefined,
	};
};

function canAddSubs(
	tournament: Tournament,
	tournamentTeamId: number,
	user: { id: number } | undefined,
) {
	if (tournament.ownedTeamByUser(user)?.id !== tournamentTeamId) return false;

	return (
		tournament.hasStarted &&
		!tournament.everyBracketOver &&
		tournament.autonomousSubs &&
		tournament.teamMemberOfProgressStatus(user)?.type !== "THANKS_FOR_PLAYING"
	);
}
