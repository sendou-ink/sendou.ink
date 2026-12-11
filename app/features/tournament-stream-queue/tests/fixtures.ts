import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import type { TournamentSettings } from "~/db/tables-json";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";

export const CAST_ACCOUNT = "stream_queue_cast";
export const OTHER_CAST_ACCOUNT = "stream_queue_other";

/**
 * A tournament of the four teams of `teamRosters` (seed order) in a started single elimination bracket: the two
 * semifinals playable, the final not. Online unless `isLan`. Has the cast channels {@link CAST_ACCOUNT} and
 * {@link OTHER_CAST_ACCOUNT}.
 */
export async function createStartedTournament(
	args: Parameters<typeof createUnstartedTournament>[0],
) {
	const tournament = await createUnstartedTournament(args);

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

/**
 * A tournament of the teams of `teamRosters` (seed order, all checked in) whose bracket hasn't started, single
 * elimination unless `bracketProgression` says otherwise. Online unless `isLan`. Has the cast channels
 * {@link CAST_ACCOUNT} and {@link OTHER_CAST_ACCOUNT}. Returns the tournament and its team ids in seed order.
 */
export async function createUnstartedTournament({
	authorId,
	teamRosters,
	isLan = false,
	bracketProgression,
}: {
	authorId: number;
	teamRosters: number[][];
	isLan?: boolean;
	bracketProgression?: TournamentSettings["bracketProgression"];
}) {
	const tournament = await TournamentFactory.create({
		authorId,
		minMembersPerTeam: Math.min(4, ...teamRosters.map((r) => r.length)),
		...(bracketProgression ? { bracketProgression } : {}),
	});
	if (isLan) {
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
	}

	const teamIds: number[] = [];
	for (const memberUserIds of teamRosters) {
		const team = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds },
			{ isCheckedIn: true },
		);
		teamIds.push(team.id);
	}
	for (const twitchAccount of [CAST_ACCOUNT, OTHER_CAST_ACCOUNT]) {
		await TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount,
		});
	}

	return { ...tournament, teamIds };
}
