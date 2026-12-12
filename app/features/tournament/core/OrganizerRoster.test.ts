import { describe, expect, test } from "vitest";
import * as OrganizerRoster from "./OrganizerRoster";
import {
	member,
	roster,
	startedTournament,
	upcomingTournament,
} from "./tests/fixtures";

const summary = (issues: OrganizerRoster.RosterIssue[]) =>
	issues.map((issue) => `${issue.type}:${issue.severity}`);

describe("OrganizerRoster.rosterIssues", () => {
	test.each([
		{
			why: "an unchanged roster",
			tournament: () => upcomingTournament(),
			teamId: 1,
			memberUserIds: roster(1, 4),
			expected: [],
		},
		{
			why: "a new team with a player of another team before the start",
			tournament: () => upcomingTournament(),
			teamId: undefined,
			memberUserIds: [101, 102, 103, member(2, 1)],
			expected: ["ON_OTHER_TEAM:BLOCKER"],
		},
		{
			why: "a player of another team after the start, as a sub",
			tournament: () => startedTournament(),
			teamId: 1,
			memberUserIds: [...roster(1, 4), member(2, 1)],
			expected: ["ON_OTHER_TEAM:WARNING", "REGISTRATION_CLOSED:WARNING"],
		},
		{
			why: "growing above the tournament's max roster",
			tournament: () => upcomingTournament({ teamOneSize: 6 }),
			teamId: 1,
			memberUserIds: [...roster(1, 6), 999],
			expected: ["ABOVE_TOURNAMENT_MAX:WARNING", "REGISTRATION_CLOSED:WARNING"],
		},
		{
			why: "keeping a roster already above the tournament's max",
			tournament: () => upcomingTournament({ teamOneSize: 7 }),
			teamId: 1,
			memberUserIds: roster(1, 7),
			expected: [],
		},
		{
			why: "growing past the organizer ceiling",
			tournament: () => upcomingTournament({ teamOneSize: 12 }),
			teamId: 1,
			memberUserIds: [...roster(1, 12), 999],
			expected: ["TOO_MANY_MEMBERS:BLOCKER", "REGISTRATION_CLOSED:WARNING"],
		},
		{
			why: "going below the minimum roster once checked in",
			tournament: () => upcomingTournament(),
			teamId: 1,
			memberUserIds: roster(1, 3),
			expected: ["BELOW_MIN_ROSTER:BLOCKER"],
		},
		{
			why: "going below the minimum roster before checking in",
			tournament: () => upcomingTournament({ teamOneCheckedIn: false }),
			teamId: 1,
			memberUserIds: roster(1, 3),
			expected: [],
		},
		{
			why: "dropping a player who already played",
			tournament: () => startedTournament([member(1, 3)]),
			teamId: 1,
			memberUserIds: [...roster(1, 3), 999],
			expected: ["REMOVES_PARTICIPANT:BLOCKER", "REGISTRATION_CLOSED:WARNING"],
		},
		{
			why: "dropping a player who hasn't played yet",
			tournament: () => startedTournament([member(1, 0)]),
			teamId: 1,
			memberUserIds: [...roster(1, 3), 999],
			expected: ["REGISTRATION_CLOSED:WARNING"],
		},
	])("$why", ({ tournament, teamId, memberUserIds, expected }) => {
		const built = tournament();

		expect(
			summary(
				OrganizerRoster.rosterIssues({
					tournament: built,
					team: teamId ? built.teamById(teamId) : undefined,
					memberUserIds,
				}),
			),
		).toEqual(expected);
	});

	test("counts members without an account towards the roster size", () => {
		const tournament = upcomingTournament();

		expect(
			OrganizerRoster.rosterIssues({
				tournament,
				team: tournament.teamById(1),
				memberUserIds: roster(1, 3),
				rosterSize: 4,
			}),
		).toEqual([]);
	});

	test("the roster must keep the given owner", () => {
		const tournament = upcomingTournament({ teamOneSize: 5 });

		expect(
			summary(
				OrganizerRoster.rosterIssues({
					tournament,
					team: tournament.teamById(1),
					memberUserIds: roster(1, 5).slice(1),
					ownerUserId: member(1, 0),
				}),
			),
		).toEqual(["REMOVES_CAPTAIN:BLOCKER"]);
	});
});

describe("OrganizerRoster.addMemberIssues", () => {
	test.each([
		{
			why: "a free player",
			userId: 999,
			expected: ["REGISTRATION_CLOSED:WARNING"],
		},
		{
			why: "a member of the team",
			userId: member(1, 1),
			expected: ["ALREADY_ON_TEAM:BLOCKER"],
		},
		{
			why: "a member of another team",
			userId: member(2, 1),
			expected: ["ON_OTHER_TEAM:BLOCKER", "REGISTRATION_CLOSED:WARNING"],
		},
	])("$why", ({ userId, expected }) => {
		const tournament = upcomingTournament();

		expect(
			summary(
				OrganizerRoster.addMemberIssues({
					tournament,
					team: tournament.teamById(1)!,
					userId,
				}),
			),
		).toEqual(expected);
	});
});

describe("OrganizerRoster.removeMemberIssues", () => {
	test.each([
		{ why: "a regular member", userId: member(1, 4), expected: [] },
		{
			why: "not on the team",
			userId: member(2, 1),
			expected: ["NOT_ON_TEAM:BLOCKER"],
		},
		{
			why: "the captain",
			userId: member(1, 0),
			expected: ["REMOVES_CAPTAIN:BLOCKER"],
		},
	])("$why", ({ userId, expected }) => {
		const tournament = upcomingTournament({ teamOneSize: 5 });

		expect(
			summary(
				OrganizerRoster.removeMemberIssues({
					tournament,
					team: tournament.teamById(1)!,
					userId,
				}),
			),
		).toEqual(expected);
	});
});

describe("OrganizerRoster.captainIssues", () => {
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
				OrganizerRoster.captainIssues({
					team: upcomingTournament().teamById(1)!,
					userId,
				}),
			),
		).toEqual(expected);
	});
});

describe("OrganizerRoster.blockerOf", () => {
	test("is undefined when there are only warnings", () => {
		expect(
			OrganizerRoster.blockerOf([
				{ type: "REGISTRATION_CLOSED", severity: "WARNING" },
			]),
		).toBeUndefined();
	});
});
