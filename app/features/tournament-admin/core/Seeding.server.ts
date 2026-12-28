/**
 * The organizer's edits of a tournament's teams before it starts, made on the admin seeds page and through the
 * public API: their seeds, the brackets they start in and their A/B divisions. Each saves, clears the tournament's
 * cache and tells the tournament's pages, the checks failing as error toasts.
 */
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import { clearTournamentDataCache } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentChannel } from "~/features/tournament-bracket/tournament-bracket-utils";
import { errorToastIfFalsy } from "~/utils/toasts.server";

/** Saves the seeding, `seeds` the team ids from the first seed on. */
export async function updateSeeds({
	tournament,
	seeds,
}: {
	tournament: Tournament;
	seeds: number[];
}) {
	errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");

	await TournamentRepository.updateTeamSeeds({
		tournamentId: tournament.ctx.id,
		teamIds: onlyTeamsOfTournament(tournament, seeds, (id) => id),
	});

	afterUpdate(tournament);
}

/** Saves the starting bracket of each team, one of the brackets no other bracket sources teams for. */
export async function updateStartingBrackets({
	tournament,
	startingBrackets,
}: {
	tournament: Tournament;
	startingBrackets: Array<{
		tournamentTeamId: number;
		startingBracketIdx: number;
	}>;
}) {
	errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");

	const validBracketIdxs = tournament.ctx.settings.bracketProgression.flatMap(
		(bracket, bracketIdx) => (!bracket.sources ? [bracketIdx] : []),
	);

	errorToastIfFalsy(
		startingBrackets.every((t) =>
			validBracketIdxs.includes(t.startingBracketIdx),
		),
		"Invalid starting bracket idx",
	);

	await TournamentTeamRepository.updateStartingBrackets(
		onlyTeamsOfTournament(
			tournament,
			startingBrackets,
			(t) => t.tournamentTeamId,
		),
	);

	afterUpdate(tournament);
}

/** Saves the A/B division of each team (`null` = unassigned), for a tournament with a starting bracket using them. */
export async function updateAbDivisions({
	tournament,
	abDivisions,
}: {
	tournament: Tournament;
	abDivisions: Array<{ tournamentTeamId: number; abDivision: 0 | 1 | null }>;
}) {
	errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");

	errorToastIfFalsy(
		tournament.ctx.settings.bracketProgression.some(
			(bracket) => !bracket.sources && bracket.settings?.hasAbDivisions,
		),
		"No starting bracket has A/B divisions enabled",
	);

	await TournamentTeamRepository.updateAbDivisions(
		onlyTeamsOfTournament(tournament, abDivisions, (t) => t.tournamentTeamId),
	);

	afterUpdate(tournament);
}

function afterUpdate(tournament: Tournament) {
	clearTournamentDataCache(tournament.ctx.id);

	ChatSystemMessage.send({ channel: tournamentChannel(tournament.ctx.id) });
}

/** Skips teams that unregistered after the organizer loaded the page (and ids of other tournaments' teams). */
function onlyTeamsOfTournament<T>(
	tournament: Tournament,
	items: T[],
	tournamentTeamId: (item: T) => number,
) {
	const validTeamIds = new Set(tournament.ctx.teams.map((t) => t.id));

	return items.filter((item) => validTeamIds.has(tournamentTeamId(item)));
}
