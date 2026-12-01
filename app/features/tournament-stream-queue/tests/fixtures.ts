import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";

export const CAST_ACCOUNT = "stream_queue_cast";
export const OTHER_CAST_ACCOUNT = "stream_queue_other";

/**
 * A tournament of the four teams of `teamRosters` (seed order) in a started single elimination bracket: the two
 * semifinals playable, the final not. Online unless `isLan`. Has the cast channels {@link CAST_ACCOUNT} and
 * {@link OTHER_CAST_ACCOUNT}.
 */
export async function createStartedTournament({
	authorId,
	teamRosters,
	isLan = false,
}: {
	authorId: number;
	teamRosters: number[][];
	isLan?: boolean;
}) {
	const tournament = await TournamentFactory.create({ authorId });
	if (isLan) {
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
	}

	for (const memberUserIds of teamRosters) {
		await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds },
			{ isCheckedIn: true },
		);
	}
	for (const twitchAccount of [CAST_ACCOUNT, OTHER_CAST_ACCOUNT]) {
		await TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount,
		});
	}

	await TournamentFactory.startBracket(tournament.id);

	const started = await tournamentFromDB(tournament.id);
	const matches = started.brackets[0].data.match.toSorted(
		(a, b) => a.roundId - b.roundId || a.number - b.number,
	);

	return {
		tournamentId: tournament.id,
		semifinalIds: [matches[0].id, matches[1].id] as const,
		finalId: matches[2].id,
	};
}
