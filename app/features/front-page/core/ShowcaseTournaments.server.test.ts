import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import * as ShowcaseTournaments from "./ShowcaseTournaments.server";

const users = UserFactory.pool();

const roundRobinOnly = (
	teamsPerGroup: number,
): TournamentSettings["bracketProgression"] => [
	{
		name: "Groups",
		type: "round_robin",
		requiresCheckIn: false,
		settings: { teamsPerGroup },
	},
];

describe("ShowcaseTournaments.frontPageTournaments", () => {
	beforeEach(async () => {
		await users.create(9);
		ShowcaseTournaments.clearCachedTournaments();
	});

	const playedTournamentResult = async (
		bracketProgression: TournamentSettings["bracketProgression"],
	) => {
		const tournament = await TournamentFactory.createPlayed(
			{
				authorId: users.id(9),
				minMembersPerTeam: 1,
				bracketProgression,
			},
			{
				teamRosters: [1, 2, 3, 4, 5, 6, 7, 8].map((idx) => [users.id(idx)]),
				playedOut: "all",
			},
		);

		const { results } = await ShowcaseTournaments.frontPageTournaments();
		const result = results.find((candidate) => candidate.id === tournament.id);
		expect(result).toBeDefined();

		return result!;
	};

	test("lists every group winner of a round robin only tournament with its group", async () => {
		const result = await playedTournamentResult(roundRobinOnly(4));

		expect(result.firstPlacers.map((placer) => placer.div)).toEqual([
			"Group A",
			"Group B",
		]);
	});

	test("shows the roster of the lone winner of a single group round robin", async () => {
		const result = await playedTournamentResult(roundRobinOnly(8));

		expect(result.firstPlacers).toHaveLength(1);
		expect(result.firstPlacers[0].div).toBeNull();
		expect(result.firstPlacers[0].members).toHaveLength(1);
	});
});
