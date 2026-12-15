import type { TournamentSettings } from "~/db/tables-json";
import * as Engine from "~/features/tournament-bracket/core/engine";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	checkedInTo,
	testTournament,
	testTournamentData,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";

const SINGLE_BRACKET = [
	{
		name: "Main Bracket",
		type: "single_elimination" as const,
		requiresCheckIn: false,
		settings: {},
	},
];

export const member = (teamId: number, index: number) => teamId * 10 + index;
export const roster = (teamId: number, size: number) =>
	Array.from({ length: size }, (_, index) => member(teamId, index));

/** Team 1 and 2 registered to a tournament that hasn't started, team 1 checked in with `teamOneSize` members owned by its first. */
export const upcomingTournament = ({
	teamOneSize = 4,
	teamOneCheckedIn = true,
	settings,
}: {
	teamOneSize?: number;
	teamOneCheckedIn?: boolean;
	settings?: Partial<TournamentSettings>;
} = {}) =>
	testTournament({
		ctx: {
			settings: { bracketProgression: SINGLE_BRACKET, ...settings },
			teams: [
				tournamentCtxTeam(1, {
					memberUserIds: roster(1, teamOneSize),
					ownerUserId: member(1, 0),
					checkIns: teamOneCheckedIn ? checkedInTo() : [],
				}),
				tournamentCtxTeam(2, {
					memberUserIds: roster(2, 4),
					ownerUserId: member(2, 0),
				}),
			],
		},
	});

/** Teams 1 and 2 of 4 members playing their first swiss match, `participatedUserIds` having played already. */
export const startedTournament = (participatedUserIds: number[] = []) => {
	const data = testTournamentData({
		data: Engine.create({
			type: "swiss",
			seeding: [1, 2],
			settings: {},
		}),
		ctx: {
			settings: {
				bracketProgression: [
					{
						name: "Main Bracket",
						type: "swiss",
						requiresCheckIn: false,
						settings: {},
					},
				],
			},
		},
	});
	data.ctx.teams = data.ctx.teams.map((team) => ({
		...team,
		memberUserIds: roster(team.id, 4),
		ownerUserId: member(team.id, 0),
	}));

	return new Tournament({
		...data,
		participatedUsers: participatedUserIds,
	});
};
