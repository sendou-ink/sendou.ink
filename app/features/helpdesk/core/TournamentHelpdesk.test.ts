import { addDays } from "date-fns";
import { describe, expect, test } from "vitest";
import {
	member,
	startedTournament,
	upcomingTournament,
} from "~/features/tournament/core/tests/fixtures";
import * as Engine from "~/features/tournament-bracket/core/engine";
import {
	progressions,
	testTournament,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";
import { dateToDatabaseTimestamp } from "~/utils/dates";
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
				"CHECK_IN_PROBLEM",
				"RULES_QUESTION",
				"OTHER",
			],
		},
		{
			why: "no team categories without a team",
			requester: { hasTeam: false },
			expected: ["RULES_QUESTION", "OTHER"],
		},
		{
			why: "a team member gets them all",
			requester: { hasTeam: true },
			expected: [
				"ADD_PLAYER",
				"REMOVE_PLAYER",
				"CHANGE_CAPTAIN",
				"CHECK_IN_PROBLEM",
				"RULES_QUESTION",
				"OTHER",
			],
		},
	])("$why", ({ requester, expected }) => {
		expect(TournamentHelpdesk.categoriesOf(requester)).toEqual(expected);
	});
});

describe("TournamentHelpdesk.addPlayerPageOf", () => {
	const captain = member(1, 0);
	const regClosesAt = dateToDatabaseTimestamp(addDays(new Date(), 1));
	/** Team 1 lost its first match of eight teams' single elimination. */
	const knockedOut = () => {
		const teamIds = [1, 2, 3, 4, 5, 6, 7, 8];
		const bracket = Engine.create({
			type: "single_elimination",
			seeding: teamIds,
			settings: {},
		});
		const match = bracket.match.find(
			(candidate) => candidate.opponent1?.id === 1,
		)!;

		return testTournament({
			data: Engine.endSet(bracket, {
				matchId: match.id,
				winnerTeamId: match.opponent2!.id!,
			}).data,
			ctx: {
				settings: { bracketProgression: progressions.singleElimination },
				teams: teamIds.map((teamId) =>
					tournamentCtxTeam(teamId, {
						memberUserIds: [member(teamId, 0)],
						ownerUserId: member(teamId, 0),
					}),
				),
			},
		});
	};

	test.each([
		{
			why: "the register page while registration is open",
			tournament: () => upcomingTournament({ settings: { regClosesAt } }),
			userId: captain,
			expected: "/to/1/register",
		},
		{
			why: "the team's page with autonomous subs after the start",
			tournament: () => startedTournament(),
			userId: captain,
			expected: "/to/1/teams/1",
		},
		{
			why: "none between registration closing and the start",
			tournament: () => upcomingTournament(),
			userId: captain,
			expected: null,
		},
		{
			why: "none with autonomous subs off after the start",
			tournament: () => {
				const tournament = startedTournament();
				tournament.ctx.settings.autonomousSubs = false;
				return tournament;
			},
			userId: captain,
			expected: null,
		},
		{
			why: "none once the team is knocked out",
			tournament: knockedOut,
			userId: captain,
			expected: null,
		},
		{
			why: "none with a full roster",
			tournament: () =>
				upcomingTournament({ teamOneSize: 6, settings: { regClosesAt } }),
			userId: captain,
			expected: null,
		},
		{
			why: "the same page for a member who isn't the captain",
			tournament: () => startedTournament(),
			userId: member(1, 1),
			expected: "/to/1/teams/1",
		},
		{
			why: "none without a team",
			tournament: () => startedTournament(),
			userId: 999,
			expected: null,
		},
	])("$why", ({ tournament, userId, expected }) => {
		expect(
			TournamentHelpdesk.addPlayerPageOf(tournament(), { id: userId }),
		).toBe(expected);
	});
});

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
				"NOT_ON_SUB_LIST:WARNING",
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
				"NOT_ON_SUB_LIST:WARNING",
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
				"NOT_ON_SUB_LIST:WARNING",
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
				"NOT_ON_SUB_LIST:WARNING",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "above the tournament's max roster only warns",
			tournament: () => upcomingTournament({ teamOneSize: 6 }),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"NOT_ON_SUB_LIST:WARNING",
				"ROSTER_ABOVE_MAX:WARNING",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "a roster at the organizer ceiling",
			tournament: () => upcomingTournament({ teamOneSize: 12 }),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"NOT_ON_SUB_LIST:WARNING",
				"ROSTER_FULL:BLOCKER",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "a player on the sub list",
			tournament: () => upcomingTournament(),
			userId: 999,
			isBannedByOrganization: false,
			isOnSubList: true,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"ON_SUB_LIST:OK",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "no sub list check when subs are off",
			tournament: () => upcomingTournament({ settings: { enableSubs: false } }),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "no sub list check in an invitational",
			tournament: () =>
				upcomingTournament({ settings: { isInvitational: true } }),
			userId: 999,
			isBannedByOrganization: false,
			expected: [
				"NOT_ON_OTHER_TEAM:OK",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
		{
			why: "a player who can't play in the tournament",
			tournament: () => upcomingTournament(),
			userId: 999,
			ineligibleReason: "NO_FRIEND_CODE" as const,
			isBannedByOrganization: false,
			expected: [
				"NO_FRIEND_CODE:BLOCKER",
				"NOT_ON_OTHER_TEAM:OK",
				"NOT_ON_SUB_LIST:WARNING",
				"ROSTER_SIZE:OK",
				"REGISTRATION_CLOSED:WARNING",
			],
		},
	])(
		"$why",
		({
			tournament,
			userId,
			ineligibleReason = null,
			isBannedByOrganization,
			isOnSubList = false,
			expected,
		}) => {
			const built = tournament();

			expect(
				summary(
					TournamentHelpdesk.addPlayerChecks({
						tournament: built,
						team: built.teamById(1),
						userId,
						ineligibleReason,
						isBannedByOrganization,
						isOnSubList,
					}),
				),
			).toEqual(expected);
		},
	);

	test("the requester's team is gone", () => {
		expect(
			summary(
				TournamentHelpdesk.addPlayerChecks({
					tournament: upcomingTournament(),
					team: undefined,
					userId: 999,
					ineligibleReason: null,
					isBannedByOrganization: false,
					isOnSubList: false,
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
