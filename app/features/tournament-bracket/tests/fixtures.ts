import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import type { TournamentSettings } from "~/db/tables-json";

/** Two starting brackets, so as a league two divisions. */
const TWO_DIVISIONS: TournamentSettings["bracketProgression"] = [
	"Division A",
	"Division B",
].map((name) => ({
	name,
	type: "single_elimination",
	requiresCheckIn: false,
	settings: { skippedRounds: ["THIRD_PLACE_MATCH"] },
}));

/**
 * A league of two divisions, `teamUserIds` registering one-player teams that alternate between them.
 * With `isPlayedOut` both divisions are played to the end, leaving the league for its organizer to finalize.
 */
export async function createTwoDivisionLeague({
	authorId,
	teamUserIds,
	isPlayedOut = false,
}: {
	authorId: number;
	teamUserIds: number[];
	isPlayedOut?: boolean;
}) {
	const tournament = await TournamentFactory.create(
		{ authorId, bracketProgression: TWO_DIVISIONS, minMembersPerTeam: 1 },
		{ isLeague: true },
	);
	for (const [idx, userId] of teamUserIds.entries()) {
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [userId] },
			{ isCheckedIn: true, startingBracketIdx: idx % 2 },
		);
	}

	if (isPlayedOut) await TournamentFactory.playOut(tournament.id, [0, 1]);

	return tournament;
}
