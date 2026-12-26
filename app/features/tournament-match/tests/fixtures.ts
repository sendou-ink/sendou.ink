import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";

type UserPool = ReturnType<typeof UserFactory.pool>;

/**
 * The first set of a started bracket of two teams organized by the admin (`"admin"`), who plays on team one. Fills
 * `players` with `playerCount` (at least nine) users after the admin: team one is the admin and the first five, six
 * members so that it has subs and picks its roster from them, team two the next four.
 */
export async function startMatchOfAdminTeam(
	players: UserPool,
	playerCount: number,
) {
	const organizerId = (await UserFactory.createAdmin()).id;
	await players.create(playerCount);

	const tournament = await TournamentFactory.create({ authorId: organizerId });

	const teamOne = await TournamentTeamFactory.create(
		{
			tournamentId: tournament.id,
			memberUserIds: [organizerId, ...players.ids(5)],
		},
		{ isCheckedIn: true },
	);
	await TournamentTeamFactory.create(
		{ tournamentId: tournament.id, memberUserIds: players.ids(9).slice(5) },
		{ isCheckedIn: true },
	);

	const [match] = await TournamentFactory.startBracket(tournament.id);

	return {
		organizerId,
		tournamentId: tournament.id,
		matchId: match.id,
		teamOneId: teamOne.id,
	};
}
