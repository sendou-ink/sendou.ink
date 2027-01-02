import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchScheduleFactory from "~/db/seed/factories/TournamentMatchScheduleFactory";
import * as TournamentTeamFactory from "~/db/seed/factories/TournamentTeamFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { daysAgo } from "~/utils/dates";
import { callHandler } from "~/utils/Test";
import type { GetTournamentBracketResponse } from "../schema";
import { GET } from "./api.tournament.$id.brackets.$bidx";

const DAY_2_BRACKET_IDX = 1;

const users = UserFactory.pool();

const fetchBracket = async (tournamentId: number, bracketIdx: number) => {
	const response = await callHandler(GET, {
		params: { id: String(tournamentId), bidx: String(bracketIdx) },
	});

	return (await response.json()) as GetTournamentBracketResponse;
};

/** Four one-player teams play groups, all advancing to a day 2 bracket whose check-in opens tomorrow. Only the first team has checked in to it. */
const tournamentBeforeDay2CheckIn = async () => {
	const tournament = await TournamentFactory.create({
		authorId: users.id(1),
		minMembersPerTeam: 1,
		bracketProgression: [
			{
				type: "round_robin",
				name: "Groups",
				requiresCheckIn: false,
				settings: {},
			},
			{
				type: "single_elimination",
				name: "Day 2",
				requiresCheckIn: true,
				startTime: daysAgo(-1),
				settings: {},
				sources: [{ bracketIdx: 0, placements: [1, 2, 3, 4] }],
			},
		],
	});

	const teamIds: number[] = [];
	for (const [index, userId] of users.ids().entries()) {
		const team = await TournamentTeamFactory.create(
			{ tournamentId: tournament.id, memberUserIds: [userId] },
			{
				isCheckedIn: true,
				checkedInToBracketIdxs: index === 0 ? [DAY_2_BRACKET_IDX] : [],
			},
		);
		teamIds.push(team.id);
	}

	await TournamentFactory.playOut(tournament.id, 0);

	return { tournamentId: tournament.id, teamIds };
};

describe("GET /api/tournament/:id/brackets/:bidx", () => {
	beforeEach(async () => {
		await users.create(4);
	});

	test("lists the teams not checked in to a bracket as not checked in before its check-in opens", async () => {
		const {
			tournamentId,
			teamIds: [checkedInTeamId, ...pendingTeamIds],
		} = await tournamentBeforeDay2CheckIn();

		const { teams } = await fetchBracket(tournamentId, DAY_2_BRACKET_IDX);

		expect(teams).toHaveLength(4);
		expect(teams).toContainEqual({ id: checkedInTeamId, checkedIn: true });
		for (const teamId of pendingTeamIds) {
			expect(teams).toContainEqual({ id: teamId, checkedIn: false });
		}
	});

	test("gives the times of a league bracket in seconds", async () => {
		const playableAt = Temporal.Instant.from("2026-11-02T00:00:00Z");
		const scheduledAt = Temporal.Instant.from("2026-11-04T19:00:00Z");
		const league = await TournamentFactory.create(
			{ authorId: users.id(1), minMembersPerTeam: 1 },
			{ isLeague: true },
		);
		for (const userId of users.ids()) {
			await TournamentTeamFactory.create(
				{ tournamentId: league.id, memberUserIds: [userId] },
				{ isCheckedIn: true },
			);
		}
		const [match] = await TournamentFactory.startBracket(league.id, {
			isPlayableAt: () => playableAt,
		});
		await TournamentMatchScheduleFactory.schedule({
			matchId: match.id,
			scheduledAt,
		});

		const { data } = await fetchBracket(league.id, 0);

		expect(data.stage[0].createdAt).toEqual(expect.any(Number));
		expect(data.round[0].isPlayableAt).toBe(
			playableAt.epochMilliseconds / 1000,
		);
		expect(data.match.find(({ id }) => id === match.id)?.scheduledAt).toBe(
			scheduledAt.epochMilliseconds / 1000,
		);
	});
});
