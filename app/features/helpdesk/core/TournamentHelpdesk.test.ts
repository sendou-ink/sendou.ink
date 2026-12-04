import { describe, expect, test } from "vitest";
import * as Engine from "~/features/tournament-bracket/core/engine";
import { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	checkedInTo,
	progressions,
	testTournament,
	testTournamentData,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";
import * as TournamentHelpdesk from "./TournamentHelpdesk";

describe("TournamentHelpdesk.settingsOf", () => {
	test("is off for a tournament that never turned it on", () => {
		expect(TournamentHelpdesk.settingsOf({}).enabled).toBe(false);
	});
});

describe("TournamentHelpdesk.categoriesOf", () => {
	test.each([
		{
			why: "every category for the inbox",
			requester: undefined,
			expected: [
				"ADD_PLAYER",
				"REMOVE_PLAYER",
				"CHANGE_CAPTAIN",
				"SCORE_DISPUTE",
				"CHECK_IN_PROBLEM",
				"RULES_QUESTION",
				"OTHER",
			],
		},
		{
			why: "no team categories without a team",
			requester: { team: null },
			expected: ["RULES_QUESTION", "OTHER"],
		},
		{
			why: "no score dispute before the team has a match",
			requester: { team: { hasMatches: false } },
			expected: [
				"ADD_PLAYER",
				"REMOVE_PLAYER",
				"CHANGE_CAPTAIN",
				"CHECK_IN_PROBLEM",
				"RULES_QUESTION",
				"OTHER",
			],
		},
		{
			why: "a team with a match gets them all",
			requester: { team: { hasMatches: true } },
			expected: [
				"ADD_PLAYER",
				"REMOVE_PLAYER",
				"CHANGE_CAPTAIN",
				"SCORE_DISPUTE",
				"CHECK_IN_PROBLEM",
				"RULES_QUESTION",
				"OTHER",
			],
		},
	])("$why", ({ requester, expected }) => {
		expect(TournamentHelpdesk.categoriesOf(requester)).toEqual(expected);
	});
});

const SINGLE_BRACKET = [
	{
		name: "Main Bracket",
		type: "single_elimination" as const,
		requiresCheckIn: false,
		settings: {},
	},
];

const member = (teamId: number, index: number) => teamId * 10 + index;
const roster = (teamId: number, size: number) =>
	Array.from({ length: size }, (_, index) => member(teamId, index));

/** Team 1 and 2 registered to a tournament that hasn't started, team 1 checked in with `teamOneSize` members owned by its first. */
const upcomingTournament = ({
	teamOneSize = 4,
	teamOneCheckedIn = true,
}: {
	teamOneSize?: number;
	teamOneCheckedIn?: boolean;
} = {}) =>
	testTournament({
		ctx: {
			settings: { bracketProgression: SINGLE_BRACKET },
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
const startedTournament = (participatedUserIds: number[] = []) => {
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

const summary = (checks: TournamentHelpdesk.OneClickCheck[]) =>
	checks.map((check) => `${check.key}:${check.status}`);

describe("TournamentHelpdesk.addPlayerChecks", () => {
	test.each([
		{
			why: "a free player joins a team with room",
			tournament: () => upcomingTournament(),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "an organization ban only warns",
			tournament: () => upcomingTournament(),
			userId: 999,
			isBannedByOrganization: true,
			expected: [
				"ORG_BANNED:WARNING",
				"NOT_ON_OTHER_TEAM:OK",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "a member of the team",
			tournament: () => upcomingTournament(),
			userId: member(1, 1),
			isBannedByOrganization: false,
			expected: ["ALREADY_ON_TEAM:BLOCKER"],
		},
		{
			why: "on another team before the start",
			tournament: () => upcomingTournament(),
			userId: member(2, 1),
			isBannedByOrganization: false,
			expected: [
				"ON_OTHER_TEAM:BLOCKER",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "on another team after the start, as a sub",
			tournament: () => startedTournament(),
			userId: member(2, 1),
			isBannedByOrganization: false,
			expected: [
				"ON_OTHER_TEAM:WARNING",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "a full roster",
			tournament: () => upcomingTournament({ teamOneSize: 6 }),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"ROSTER_FULL:BLOCKER",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
	])("$why", ({ tournament, userId, isBannedByOrganization, expected }) => {
		const built = tournament();

		expect(
			summary(
				TournamentHelpdesk.addPlayerChecks({
					tournament: built,
					team: built.teamById(1),
					userId,
					isBannedByOrganization,
				}),
			),
		).toEqual(expected);
	});

	test("the requester's team is gone", () => {
		expect(
			summary(
				TournamentHelpdesk.addPlayerChecks({
					tournament: upcomingTournament(),
					team: undefined,
					userId: 999,
					isBannedByOrganization: false,
				}),
			),
		).toEqual(["NO_TEAM:BLOCKER"]);
	});
});

describe("TournamentHelpdesk.removePlayerChecks", () => {
	test.each([
		{
			why: "a regular member of a team with spare players",
			tournament: () => upcomingTournament({ teamOneSize: 5 }),
			userId: member(1, 4),
			expected: ["ROSTER_SIZE_AFTER_REMOVE:OK"],
		},
		{
			why: "not on the team",
			tournament: () => upcomingTournament(),
			userId: member(2, 1),
			expected: ["NOT_ON_TEAM:BLOCKER"],
		},
		{
			why: "the owner",
			tournament: () => upcomingTournament({ teamOneSize: 5 }),
			userId: member(1, 0),
			expected: ["IS_OWNER:BLOCKER", "ROSTER_SIZE_AFTER_REMOVE:OK"],
		},
		{
			why: "below the minimum roster once checked in",
			tournament: () => upcomingTournament({ teamOneSize: 4 }),
			userId: member(1, 3),
			expected: ["BELOW_MIN_ROSTER:BLOCKER"],
		},
		{
			why: "below the minimum roster before checking in",
			tournament: () =>
				upcomingTournament({ teamOneSize: 4, teamOneCheckedIn: false }),
			userId: member(1, 3),
			expected: ["ROSTER_SIZE_AFTER_REMOVE:OK"],
		},
		{
			why: "a player who already played",
			tournament: () => startedTournament([member(1, 3)]),
			userId: member(1, 3),
			expected: ["HAS_PLAYED:BLOCKER", "BELOW_MIN_ROSTER:BLOCKER"],
		},
	])("$why", ({ tournament, userId, expected }) => {
		const built = tournament();

		expect(
			summary(
				TournamentHelpdesk.removePlayerChecks({
					tournament: built,
					team: built.teamById(1),
					userId,
				}),
			),
		).toEqual(expected);
	});
});

describe("TournamentHelpdesk.changeCaptainChecks", () => {
	test.each([
		{ why: "a member", userId: member(1, 1), expected: [] },
		{
			why: "already the captain",
			userId: member(1, 0),
			expected: ["ALREADY_CAPTAIN:BLOCKER"],
		},
		{
			why: "not on the team",
			userId: member(2, 1),
			expected: ["NOT_ON_TEAM:BLOCKER"],
		},
	])("$why", ({ userId, expected }) => {
		expect(
			summary(
				TournamentHelpdesk.changeCaptainChecks({
					team: upcomingTournament().teamById(1),
					userId,
				}),
			),
		).toEqual(expected);
	});
});

describe("TournamentHelpdesk.checkInTargetOf", () => {
	const twoStartingBrackets = () =>
		testTournament({
			ctx: {
				settings: { bracketProgression: progressions.manyStartBrackets },
				teams: [
					tournamentCtxTeam(1, { startingBracketIdx: 1, checkIns: [] }),
					tournamentCtxTeam(2, { startingBracketIdx: 0 }),
				],
			},
		});

	test("the regular check-in until the team has it", () => {
		const tournament = upcomingTournament({ teamOneCheckedIn: false });

		expect(
			TournamentHelpdesk.checkInTargetOf(tournament, tournament.teamById(1)!),
		).toEqual({ bracketIdx: 0, isRegular: true });
	});

	test("the regular check-in of a team starting in another bracket is for its own bracket", () => {
		const tournament = twoStartingBrackets();

		expect(
			TournamentHelpdesk.checkInTargetOf(tournament, tournament.teamById(1)!),
		).toEqual({ bracketIdx: 1, isRegular: true });
	});

	test("nothing once the team is checked in to its only bracket", () => {
		const tournament = upcomingTournament();

		expect(
			TournamentHelpdesk.checkInTargetOf(tournament, tournament.teamById(1)!),
		).toBeNull();
	});

	test("a follow-up bracket waiting for the team's check-in", () => {
		const data = Engine.create({
			type: "round_robin",
			seeding: [1, 2, 3, 4],
			settings: { groupCount: 1 },
		});
		for (const match of data.match) {
			if (match.winnerSide !== null || !match.opponent2) continue;
			match.winnerSide = match.opponent2.id === 1 ? "opponent2" : "opponent1";
		}
		const tournament = testTournament({
			data,
			ctx: {
				settings: {
					bracketProgression: [
						{
							name: "Groups",
							type: "round_robin",
							requiresCheckIn: false,
							settings: {},
						},
						{
							name: "Top cut",
							type: "single_elimination",
							requiresCheckIn: true,
							settings: {},
							sources: [{ bracketIdx: 0, placements: [1, 2] }],
						},
					],
				},
				teams: [1, 2, 3, 4].map((teamId) => tournamentCtxTeam(teamId)),
			},
		});
		const [pendingTeamId] = tournament.bracketByIdx(1)!.teamsPendingCheckIn!;

		expect(
			TournamentHelpdesk.checkInTargetOf(
				tournament,
				tournament.teamById(pendingTeamId)!,
			),
		).toEqual({ bracketIdx: 1, isRegular: false });
	});
});

describe("TournamentHelpdesk.checkInChecks", () => {
	test("a team short of players can't do the regular check-in", () => {
		const tournament = upcomingTournament({
			teamOneSize: 2,
			teamOneCheckedIn: false,
		});

		expect(
			summary(
				TournamentHelpdesk.checkInChecks({
					tournament,
					team: tournament.teamById(1),
				}),
			),
		).toEqual(["CHECK_IN_CONDITION:BLOCKER"]);
	});

	test("nothing left to check in for", () => {
		const tournament = upcomingTournament();

		expect(
			summary(
				TournamentHelpdesk.checkInChecks({
					tournament,
					team: tournament.teamById(1),
				}),
			),
		).toEqual(["NOTHING_TO_CHECK_IN:BLOCKER"]);
	});
});
