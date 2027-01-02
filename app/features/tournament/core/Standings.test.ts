import * as R from "remeda";
import { describe, expect, test } from "vitest";
import type { Standing } from "~/features/tournament-bracket/core/Bracket";
import * as Engine from "~/features/tournament-bracket/core/engine";
import { createResolved } from "~/features/tournament-bracket/core/engine/create";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import {
	mergeStages,
	progressions,
	testTournament,
	tournamentCtxTeam,
} from "~/features/tournament-bracket/core/tests/test-utils";
import { databaseTimestampToInstant } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import {
	matchesPlayedByTeamId,
	recordByTeamId,
	reNumberPlacements,
	sprByTeamId,
	standingsFromPersistedResults,
	tournamentStandings,
	winners,
} from "./Standings";

describe("tournamentStandings", () => {
	test("returns single-division standings for a tournament with one starting bracket", () => {
		const tournament = singleEliminationTournament();

		const result = tournamentStandings(tournament);

		expect(result.type).toBe("single");
		invariant(result.type === "single");
		expect(result.standings.length).toBeGreaterThan(0);
		expect(result.standings[0].placement).toBe(1);
		expect(result.standings[0].team.id).toBe(1);
	});

	test("returns one div per starting bracket for a tournament with multiple starting brackets", () => {
		const tournament = testTournament({
			ctx: {
				settings: { bracketProgression: progressions.manyStartBrackets },
				teams: [
					tournamentCtxTeam(1, { startingBracketIdx: 0, seed: 1 }),
					tournamentCtxTeam(2, { startingBracketIdx: 0, seed: 2 }),
					tournamentCtxTeam(3, { startingBracketIdx: 1, seed: 3 }),
					tournamentCtxTeam(4, { startingBracketIdx: 1, seed: 4 }),
				],
			},
		});

		const result = tournamentStandings(tournament);

		expect(result.type).toBe("multi");
		invariant(result.type === "multi");
		expect(result.standings).toHaveLength(2);
		for (const { div } of result.standings) {
			expect(typeof div).toBe("string");
			expect(div.length).toBeGreaterThan(0);
		}
		const divs = result.standings.map((s) => s.div);
		expect(new Set(divs).size).toBe(2);
	});

	test("ranks a division's top cut above its consolation bracket", () => {
		const tournament = divisionsWithUndergroundTournament();

		const result = tournamentStandings(tournament);

		invariant(result.type === "multi");
		const divisionA = result.standings[0].standings;
		expect(divisionA.map((s) => s.team.id)).toEqual([1, 2, 3, 4]);
		expect(divisionA.map((s) => s.placement)).toEqual([1, 2, 3, 4]);
	});

	test("places a division's teams from its groups when their underground bracket was never started", () => {
		const tournament = divisionsWithUndergroundTournament({
			undergroundStarted: false,
		});
		expect(tournament.bracketByIdx(3)?.preview).toBe(true);

		const result = tournamentStandings(tournament);

		invariant(result.type === "multi");
		const divisionA = result.standings[0].standings;
		expect(divisionA.map((s) => s.team.id)).toEqual([1, 2, 3, 4]);
		expect(divisionA.map((s) => s.placement)).toEqual([1, 2, 3, 4]);
	});

	test("splits A/B divisions finals into 'A' and 'B' divs with teams partitioned by abDivision", () => {
		const tournament = abDivisionsTournament();

		const result = tournamentStandings(tournament);

		expect(result.type).toBe("multi");
		invariant(result.type === "multi");
		expect(result.standings.map((s) => s.div)).toEqual(["A", "B"]);

		const [a, b] = result.standings;
		expect(a.standings.map((s) => s.team.id)).toEqual([1, 3]);
		expect(b.standings.map((s) => s.team.id)).toEqual([2, 4]);
		expect(a.standings.every((s) => s.team.abDivision === 0)).toBe(true);
		expect(b.standings.every((s) => s.team.abDivision === 1)).toBe(true);
	});

	test("re-numbers placements within each A/B division starting from 1", () => {
		const tournament = abDivisionsTournament();

		const result = tournamentStandings(tournament);

		invariant(result.type === "multi");
		const [a, b] = result.standings;
		expect(a.standings.map((s) => s.placement)).toEqual([1, 2]);
		expect(b.standings.map((s) => s.placement)).toEqual([1, 2]);
	});

	test("breaks ties of a bracket with the results of its underground bracket", () => {
		const tournament = singleEliminationWithUndergroundTournament();

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		// teams 5-8 are tied as quarterfinal losers, the underground bracket (won by 8, then 7, 6, 5) orders them
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 8, 7, 6, 5,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	test("keeps teams that skipped the underground bracket tied below those who played it", () => {
		const tournament = singleEliminationWithUndergroundTournament({
			undergroundSeeding: [7, 8],
		});

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 8, 7, 5, 6,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 7,
		]);
	});

	test("does not break ties with an underground bracket that is still in progress", () => {
		// only the underground semi-finals were played, the two teams still alive have no placement yet
		const tournament = singleEliminationWithUndergroundTournament({
			undergroundConsolationFinal: false,
			undergroundMatchesPlayed: 2,
		});

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		// teams 5-8 keep their main bracket tie: eliminated underground teams don't sort above those still in it
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 8, 5, 7, 6,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 5, 5, 5,
		]);
	});

	test("places teams eliminated in a redemption bracket above the teams of a lower placed bracket", () => {
		const tournament = groupsToRedemptionAndConsolationTournament();

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		// team 3 lost redemption (reached by placing 3rd in groups), so it is above the 5th-8th consolation teams
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 4, 3, 5, 6, 7, 8,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	test("does not break ties with an underground bracket that was never started", () => {
		// an underground bracket set in the progression can be skipped altogether
		const tournament = singleEliminationWithUndergroundTournament({
			undergroundStarted: false,
		});
		expect(tournament.bracketByIdx(1)?.preview).toBe(true);

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 8, 5, 7, 6,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 5, 5, 5,
		]);
	});

	test("breaks ties of a bracket with the finals of its underground bracket", () => {
		const tournament = singleEliminationWithUndergroundFinalsTournament();

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		// teams 5 and 6 won their underground groups, but the finals were won by 8, then 7, 6, 5
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 8, 7, 6, 5,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	test("breaks ties with the underground groups while the underground finals are in progress", () => {
		const tournament = singleEliminationWithUndergroundFinalsTournament({
			finalsMatchesPlayed: 2,
		});

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		const placementOf = (teamId: number) =>
			result.standings.find((standing) => standing.team.id === teamId)
				?.placement;

		expect([1, 2, 3, 4].map(placementOf)).toEqual([1, 2, 3, 4]);
		expect([5, 6, 7, 8].map(placementOf)).toEqual([5, 5, 7, 7]);
	});

	test("ranks the top underground finals above the lower underground finals", () => {
		const result = tournamentStandings(
			singleEliminationWithTwoUndergroundFinalsTournament(),
		);

		invariant(result.type === "single");
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 6, 5, 7, 8,
		]);
		expect(result.standings.map((s) => s.placement)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	test("keeps teams that advanced to never started top underground finals above the lower underground finals", () => {
		const tournament = singleEliminationWithTwoUndergroundFinalsTournament({
			neverStarted: "Underground Top Finals",
		});
		expect(tournament.bracketByIdx(2)?.preview).toBe(true);

		const result = tournamentStandings(tournament);

		invariant(result.type === "single");
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 5, 6, 7, 8,
		]);
	});

	test("breaks ties with the top underground finals when the lower underground finals were never started", () => {
		const result = tournamentStandings(
			singleEliminationWithTwoUndergroundFinalsTournament({
				neverStarted: "Underground Lower Finals",
			}),
		);

		invariant(result.type === "single");
		expect(result.standings.map((s) => s.team.id)).toEqual([
			1, 2, 3, 4, 6, 5, 7, 8,
		]);
	});

	test("ranks teams that reached the underground finals above those that didn't when the finals take teams from two underground brackets", () => {
		const result = tournamentStandings(
			singleEliminationWithSharedUndergroundFinalsTournament(),
		);

		invariant(result.type === "single");
		const placementOf = (teamId: number) =>
			result.standings.find((standing) => standing.team.id === teamId)
				?.placement;

		// teams 5 and 6 advanced to the finals, where 6 placed higher
		expect([6, 5, 7, 8].map(placementOf)).toEqual([5, 6, 7, 8]);
	});

	test("ranks teams that advanced from an underground bracket to another one above those that didn't", () => {
		const result = tournamentStandings(
			singleEliminationWithChainedUndergroundsTournament(),
		);

		invariant(result.type === "single");
		const placementOf = (teamId: number) =>
			result.standings.find((standing) => standing.team.id === teamId)
				?.placement;

		// teams 9 and 10 advanced, then finished last in the second underground bracket
		expect([9, 10, 11, 12].map(placementOf)).toEqual([9, 10, 11, 12]);
	});

	test("keeps quarterfinal losers 5th while the third place match is still pending", () => {
		const result = tournamentStandings(
			singleEliminationWithPendingThirdPlaceMatch(),
		);
		invariant(result.type === "single");

		const placementOf = (teamId: number) =>
			result.standings.find((standing) => standing.team.id === teamId)
				?.placement;

		expect(placementOf(1)).toBe(1);
		expect(placementOf(2)).toBe(2);
		expect([5, 6, 7, 8].map(placementOf)).toEqual([5, 5, 5, 5]);
	});

	test("splits a round robin only tournament into one div per group, placements counted within it", () => {
		const result = tournamentStandings(roundRobinOnlyTournament());

		invariant(result.type === "groups");
		expect(result.standings.map((group) => group.div)).toEqual([
			"Group A",
			"Group B",
		]);
		for (const group of result.standings) {
			expect(group.standings.map((s) => s.placement)).toEqual([1, 2, 3, 4]);
		}
		expect(
			result.standings
				.flatMap((group) => group.standings)
				.map((s) => s.team.id),
		).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6, 7, 8]));
	});

	test("leaves a group without standings until its every match is played", () => {
		const result = tournamentStandings(
			roundRobinOnlyTournament({ maxMatches: 1 }),
		);

		invariant(result.type === "groups");
		expect(result.standings.map((group) => group.standings)).toEqual([[], []]);
	});

	test("returns single standings for a round robin only tournament of one group", () => {
		const result = tournamentStandings(
			roundRobinOnlyTournament({ groupCount: 1 }),
		);

		expect(result.type).toBe("single");
	});

	test("lists the semifinal losers while the third place match is still pending", () => {
		const result = tournamentStandings(
			singleEliminationWithPendingThirdPlaceMatch(),
		);
		invariant(result.type === "single");

		const teamIds = result.standings.map((standing) => standing.team.id);

		expect(teamIds).toContain(3);
		expect(teamIds).toContain(4);
	});
});

describe("reNumberPlacements", () => {
	test("keeps already contiguous placements unchanged", () => {
		const result = reNumberPlacements([
			{ placement: 1 },
			{ placement: 2 },
			{ placement: 3 },
		]);

		expect(result.map((s) => s.placement)).toEqual([1, 2, 3]);
	});

	test("groups tied placements and skips numbers to match team count", () => {
		const result = reNumberPlacements([
			{ placement: 1 },
			{ placement: 1 },
			{ placement: 3 },
			{ placement: 3 },
			{ placement: 5 },
		]);

		expect(result.map((s) => s.placement)).toEqual([1, 1, 3, 3, 5]);
	});

	test("re-numbers from 1 when the input has been filtered (e.g. top finishers removed)", () => {
		const result = reNumberPlacements([
			{ placement: 3 },
			{ placement: 3 },
			{ placement: 5 },
			{ placement: 7 },
		]);

		expect(result.map((s) => s.placement)).toEqual([1, 1, 3, 4]);
	});

	test("adds the offset to every placement", () => {
		const result = reNumberPlacements(
			[{ placement: 1 }, { placement: 1 }, { placement: 3 }],
			10,
		);

		expect(result.map((s) => s.placement)).toEqual([11, 11, 13]);
	});

	test("preserves non-placement fields on each standing", () => {
		const result = reNumberPlacements([
			{ placement: 1, team: { id: 7 }, note: "a" },
			{ placement: 2, team: { id: 8 }, note: "b" },
		]);

		expect(result).toEqual([
			{ placement: 1, team: { id: 7 }, note: "a" },
			{ placement: 2, team: { id: 8 }, note: "b" },
		]);
	});

	test("returns an empty array when given an empty array", () => {
		expect(reNumberPlacements([])).toEqual([]);
		expect(reNumberPlacements([], 5)).toEqual([]);
	});
});

describe("sprByTeamId", () => {
	test("gives every team an SPR of 0 when they all place exactly as seeded", () => {
		const result = sprByTeamId(
			standings([
				{ id: 1, seed: 1, placement: 1 },
				{ id: 2, seed: 2, placement: 2 },
				{ id: 3, seed: 3, placement: 3 },
				{ id: 4, seed: 4, placement: 4 },
			]),
		);

		expect([...result.values()]).toEqual([0, 0, 0, 0]);
	});

	test("rewards a team for every placement it beat its seed by", () => {
		const result = sprByTeamId(
			standings([
				{ id: 4, seed: 4, placement: 1 },
				{ id: 1, seed: 1, placement: 2 },
				{ id: 2, seed: 2, placement: 3 },
				{ id: 3, seed: 3, placement: 4 },
			]),
		);

		expect(result.get(4)).toBe(3);
		expect(result.get(1)).toBe(-1);
		expect(result.get(2)).toBe(-1);
		expect(result.get(3)).toBe(-1);
	});

	test("counts tied placements as one step", () => {
		const result = sprByTeamId(
			standings([
				{ id: 3, seed: 3, placement: 1 },
				{ id: 1, seed: 1, placement: 2 },
				{ id: 2, seed: 2, placement: 3 },
				{ id: 4, seed: 4, placement: 3 },
			]),
		);

		expect(result.get(3)).toBe(2);
		expect(result.get(4)).toBe(0);
	});

	test("returns 0 for a team without a seed", () => {
		const result = sprByTeamId(
			standings([
				{ id: 2, seed: null, placement: 1 },
				{ id: 1, seed: 1, placement: 2 },
			]),
		);

		expect(result.get(2)).toBe(0);
	});

	test("compares a division's teams by their seed order within that division", () => {
		// division B of an A/B divisions tournament, seeds 1 & 3 went to division A
		const result = sprByTeamId(
			standings([
				{ id: 4, seed: 4, placement: 1 },
				{ id: 2, seed: 2, placement: 2 },
			]),
		);

		expect(result.get(4)).toBe(1);
		expect(result.get(2)).toBe(-1);
	});
});

describe("winners", () => {
	const winnerIds = (result: Parameters<typeof winners>[0]) =>
		winners(result).map((standing) => standing.team.id);

	test("returns the only 1st place team", () => {
		expect(
			winnerIds({
				type: "single",
				standings: standings([
					{ id: 1, seed: 1, placement: 1 },
					{ id: 2, seed: 2, placement: 2 },
				]),
			}),
		).toEqual([1]);
	});

	test("returns every team sharing 1st place", () => {
		expect(
			winnerIds({
				type: "single",
				standings: standings([
					{ id: 1, seed: 1, placement: 1 },
					{ id: 2, seed: 2, placement: 1 },
					{ id: 3, seed: 3, placement: 3 },
				]),
			}),
		).toEqual([1, 2]);
	});

	test("returns only the top division's 1st place teams", () => {
		expect(
			winnerIds({
				type: "multi",
				standings: [
					{
						div: "A",
						standings: standings([
							{ id: 1, seed: 1, placement: 1 },
							{ id: 2, seed: 2, placement: 2 },
						]),
					},
					{
						div: "B",
						standings: standings([
							{ id: 3, seed: 3, placement: 1 },
							{ id: 4, seed: 4, placement: 2 },
						]),
					},
				],
			}),
		).toEqual([1]);
	});

	test("returns the 1st place team of every group", () => {
		expect(
			winnerIds({
				type: "groups",
				standings: [
					{
						div: "Group A",
						standings: standings([
							{ id: 1, seed: 1, placement: 1 },
							{ id: 2, seed: 2, placement: 2 },
						]),
					},
					{
						div: "Group B",
						standings: standings([
							{ id: 3, seed: 3, placement: 1 },
							{ id: 4, seed: 4, placement: 2 },
						]),
					},
				],
			}),
		).toEqual([1, 3]);
	});

	test("returns nothing without standings", () => {
		expect(winnerIds({ type: "single", standings: [] })).toEqual([]);
	});
});

describe("standingsFromPersistedResults", () => {
	const row = (
		tournamentTeamId: number,
		placement: number,
		div: string | null,
	) => ({
		tournamentTeamId,
		userId: tournamentTeamId * 10,
		placement,
		div,
	});

	test("reads group divs of a round robin only tournament back as groups", () => {
		const result = standingsFromPersistedResults({
			tournament: roundRobinOnlyTournament(),
			results: [
				row(1, 1, "Group A"),
				row(2, 1, "Group B"),
				row(3, 2, "Group B"),
				row(4, 2, "Group A"),
			],
		});

		invariant(result?.type === "groups");
		expect(
			result.standings.map((group) => ({
				div: group.div,
				teamIds: group.standings.map((s) => s.team.id),
			})),
		).toEqual([
			{ div: "Group A", teamIds: [1, 4] },
			{ div: "Group B", teamIds: [2, 3] },
		]);
	});

	test("reads results stored before groups were divisions as single standings", () => {
		const result = standingsFromPersistedResults({
			tournament: roundRobinOnlyTournament(),
			results: [row(1, 1, null), row(2, 1, null)],
		});

		expect(result?.type).toBe("single");
	});
});

describe("matchesPlayedByTeamId", () => {
	test("tags each match with the bracket index it was actually played in", () => {
		const tournament = roundRobinToSingleEliminationTournament();

		const matches = matchesPlayedByTeamId(tournament).get(1) ?? [];

		// team 1 plays 3 round robin matches (bracket idx 0) and 1 single elimination match (bracket idx 1)
		const roundRobinMatches = matches.filter((m) => m.bracketIdx === 0);
		const singleEliminationMatches = matches.filter((m) => m.bracketIdx === 1);

		expect(roundRobinMatches).toHaveLength(3);
		expect(singleEliminationMatches).toHaveLength(1);
	});

	test("includes matches of brackets that are not part of the standings, in the order they were played", () => {
		const tournament = roundRobinWithRedemptionTournament();

		const matches = matchesPlayedByTeamId(tournament).get(4) ?? [];

		// 3 round robin matches, the redemption bracket match and the final stage match
		expect(matches.map((match) => match.bracketIdx)).toEqual([0, 0, 0, 2, 1]);
	});
});

describe("recordByTeamId", () => {
	test("sums set and map results over every bracket the team played", () => {
		const tournament = roundRobinToSingleEliminationTournament();

		const records = recordByTeamId(tournament);

		// wins the 3 round robin matches and the single elimination final, 2-0 each
		expect(records.get(1)).toEqual({
			setWins: 4,
			setLosses: 0,
			mapWins: 8,
			mapLosses: 0,
		});
		expect(records.get(4)).toEqual({
			setWins: 0,
			setLosses: 3,
			mapWins: 0,
			mapLosses: 6,
		});
	});

	test("counts a walkover with no maps reported as a set win and loss with no maps", () => {
		const tournament = singleEliminationWithWalkoverTournament();

		const records = recordByTeamId(tournament);

		expect(records.get(1)).toEqual({
			setWins: 1,
			setLosses: 0,
			mapWins: 0,
			mapLosses: 0,
		});
		expect(records.get(4)).toEqual({
			setWins: 0,
			setLosses: 1,
			mapWins: 0,
			mapLosses: 0,
		});
	});
});

function roundRobinToSingleEliminationTournament() {
	const data = playOutLowerIdWins(
		mergeStages(
			createResolved({
				type: "round_robin",
				seeding: [1, 2, 3, 4],
				settings: { groupCount: 1 },
			}),
			createResolved({
				type: "single_elimination",
				seeding: [1, 2],
				settings: {},
			}),
		),
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: progressions.roundRobinToSingleElimination,
			},
			teams: [
				tournamentCtxTeam(1, { startingBracketIdx: 0, seed: 1 }),
				tournamentCtxTeam(2, { startingBracketIdx: 0, seed: 2 }),
				tournamentCtxTeam(3, { startingBracketIdx: 0, seed: 3 }),
				tournamentCtxTeam(4, { startingBracketIdx: 0, seed: 4 }),
			],
		},
		data,
	});
}

function roundRobinOnlyTournament({
	groupCount = 2,
	maxMatches,
}: {
	groupCount?: number;
	maxMatches?: number;
} = {}) {
	const teamIds = [1, 2, 3, 4, 5, 6, 7, 8];
	const data = playOut(
		createResolved({
			type: "round_robin",
			seeding: teamIds,
			settings: { groupCount },
		}),
		(one, two) => one < two,
		maxMatches,
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "round_robin",
						name: "Groups",
						requiresCheckIn: false,
						settings: {},
					},
				],
			},
			teams: teamIds.map((id) => tournamentCtxTeam(id, { seed: id })),
		},
		data,
	});
}

function roundRobinWithRedemptionTournament() {
	const merged = mergeStages(
		playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [1, 2, 3, 4],
				settings: { groupCount: 1 },
			}),
		),
		playOut(
			createResolved({
				type: "single_elimination",
				seeding: [3, 4],
				settings: {},
			}),
			(one, two) => one > two,
		),
		playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [1, 2, 4],
				settings: {},
			}),
		),
	);

	// the redemption bracket (idx 2) was played before the final stage (idx 1)
	const stageNames = ["Groups Stage", "Redemption", "Final Stage"];
	const data = {
		...merged,
		stage: merged.stage.map((stage, stageIdx) => ({
			...stage,
			name: stageNames[stageIdx],
			createdAt: databaseTimestampToInstant(stageIdx + 1),
		})),
	};

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "round_robin",
						name: "Groups Stage",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "single_elimination",
						name: "Final Stage",
						requiresCheckIn: false,
						settings: {},
						sources: [
							{ bracketIdx: 0, placements: [1, 2] },
							{ bracketIdx: 2, placements: [1] },
						],
					},
					{
						type: "single_elimination",
						name: "Redemption",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [3, 4] }],
					},
				],
			},
			teams: [1, 2, 3, 4].map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

function groupsToRedemptionAndConsolationTournament() {
	const data = mergeStages(
		playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [1, 2, 3, 4, 5, 6, 7, 8],
				settings: { groupCount: 1 },
			}),
		),
		// the higher seed wins so team 4 advances to the top cut and team 3 is eliminated
		playOut(
			createResolved({
				type: "single_elimination",
				seeding: [3, 4],
				settings: {},
			}),
			(one, two) => one > two,
		),
		playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [1, 2, 4],
				settings: {},
			}),
		),
		playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [5, 6, 7, 8],
				settings: { consolationFinal: true },
			}),
		),
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "round_robin",
						name: "Groups",
						requiresCheckIn: false,
						settings: { groupCount: 1 },
					},
					{
						type: "single_elimination",
						name: "Redemption",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [3, 4] }],
					},
					{
						type: "single_elimination",
						name: "Top Cut",
						requiresCheckIn: false,
						settings: {},
						sources: [
							{ bracketIdx: 1, placements: [1] },
							{ bracketIdx: 0, placements: [1, 2] },
						],
					},
					{
						type: "single_elimination",
						name: "Consolation",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [5, 6, 7, 8] }],
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

function divisionsWithUndergroundTournament({
	undergroundStarted = true,
}: {
	undergroundStarted?: boolean;
} = {}) {
	const playedStages = (
		[
			["A Groups", "round_robin", [1, 2, 3, 4]],
			["B Groups", "round_robin", [5, 6, 7, 8]],
			["A Top Cut", "single_elimination", [1, 2]],
			["A Underground", "single_elimination", [3, 4]],
			["B Top Cut", "single_elimination", [5, 6]],
		] as const
	).filter(([name]) => undergroundStarted || name !== "A Underground");
	const merged = mergeStages(
		...playedStages.map(([, type, seeding]) =>
			playOutLowerIdWins(
				createResolved({
					type,
					seeding: [...seeding],
					settings: type === "round_robin" ? { groupCount: 1 } : {},
				}),
			),
		),
	);
	const data = {
		...merged,
		stage: merged.stage.map((stage, stageIdx) => ({
			...stage,
			name: playedStages[stageIdx][0],
		})),
	};

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "round_robin",
						name: "A Groups",
						requiresCheckIn: false,
						settings: { groupCount: 1 },
					},
					{
						type: "round_robin",
						name: "B Groups",
						requiresCheckIn: false,
						settings: { groupCount: 1 },
					},
					{
						type: "single_elimination",
						name: "A Top Cut",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [1, 2] }],
					},
					{
						type: "single_elimination",
						name: "A Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [3, 4] }],
					},
					{
						type: "single_elimination",
						name: "B Top Cut",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 1, placements: [1, 2] }],
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, {
					startingBracketIdx: id <= 4 ? 0 : 1,
					seed: id,
				}),
			),
		},
		data,
	});
}

/** Team 4 drops out before playing, so its first match is force-ended with no maps reported. */
function singleEliminationWithWalkoverTournament() {
	const data = Engine.endDroppedTeamMatches(
		createResolved({
			type: "single_elimination",
			seeding: [1, 2, 3, 4],
			settings: {},
		}),
		[4],
	).data;

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: progressions.singleElimination,
			},
			teams: [1, 2, 3, 4].map((id) => tournamentCtxTeam(id, { seed: id })),
		},
		data,
	});
}

function singleEliminationTournament() {
	const data = playOutLowerIdWins(
		createResolved({
			type: "single_elimination",
			seeding: [1, 2, 3, 4],
			settings: {},
		}),
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: progressions.singleElimination,
			},
			teams: [
				tournamentCtxTeam(1, { seed: 1 }),
				tournamentCtxTeam(2, { seed: 2 }),
				tournamentCtxTeam(3, { seed: 3 }),
				tournamentCtxTeam(4, { seed: 4 }),
			],
		},
		data,
	});
}

/** Eight teams, every match reported except the third place match. */
function singleEliminationWithPendingThirdPlaceMatch() {
	let data = createResolved({
		type: "single_elimination",
		seeding: [1, 2, 3, 4, 5, 6, 7, 8],
		settings: { consolationFinal: true },
	});
	const thirdPlaceRoundId = data.round.find(
		(round) => round.section === "finals",
	)!.id;

	while (true) {
		const pending = data.match.find(
			(match) =>
				match.roundId !== thirdPlaceRoundId &&
				typeof match.opponent1?.id === "number" &&
				typeof match.opponent2?.id === "number" &&
				!match.winnerSide,
		);
		if (!pending) break;

		const winnerIsOpp1 =
			(pending.opponent1!.id as number) < (pending.opponent2!.id as number);
		data = Engine.reportResult(data, {
			matchId: pending.id,
			scores: [winnerIsOpp1 ? 2 : 0, winnerIsOpp1 ? 0 : 2],
			winnerSide: winnerIsOpp1 ? "opponent1" : "opponent2",
		}).data;
	}

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, { seed: id }),
			),
		},
		data,
	});
}

function singleEliminationWithUndergroundTournament({
	undergroundSeeding = [5, 6, 7, 8],
	undergroundConsolationFinal = undergroundSeeding.length > 2,
	undergroundMatchesPlayed,
	undergroundStarted = true,
}: {
	undergroundSeeding?: number[];
	undergroundConsolationFinal?: boolean;
	undergroundMatchesPlayed?: number;
	undergroundStarted?: boolean;
} = {}) {
	const mainBracket = playOut(
		createResolved({
			type: "single_elimination",
			seeding: [1, 2, 3, 4, 5, 6, 7, 8],
			settings: { consolationFinal: true },
		}),
		(one, two) => one < two,
	);

	const data = undergroundStarted
		? mergeStages(
				mainBracket,
				playOut(
					createResolved({
						type: "single_elimination",
						seeding: undergroundSeeding,
						settings: { consolationFinal: undergroundConsolationFinal },
					}),
					(one, two) => one > two,
					undergroundMatchesPlayed,
				),
			)
		: mainBracket;

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "single_elimination",
						name: "Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-1] }],
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

/** Teams 5-8 play underground groups (lower id wins) and then underground finals (higher id wins). */
function singleEliminationWithUndergroundFinalsTournament({
	finalsMatchesPlayed,
}: {
	finalsMatchesPlayed?: number;
} = {}) {
	const data = mergeStages(
		playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [1, 2, 3, 4, 5, 6, 7, 8],
				settings: { consolationFinal: true },
			}),
		),
		playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [5, 6, 7, 8],
				settings: { groupCount: 2 },
			}),
		),
		playOut(
			createResolved({
				type: "single_elimination",
				seeding: [5, 6, 7, 8],
				settings: { consolationFinal: true },
			}),
			(one, two) => one > two,
			finalsMatchesPlayed,
		),
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "round_robin",
						name: "Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-1] }],
					},
					{
						type: "single_elimination",
						name: "Underground Finals",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 1, placements: [1, 2] }],
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

/**
 * Teams 5-8 play one underground group (lower id wins), its top two the top finals (won by team 6)
 * and the other two the lower finals (won by team 7).
 */
function singleEliminationWithTwoUndergroundFinalsTournament({
	neverStarted,
}: {
	neverStarted?: "Underground Top Finals" | "Underground Lower Finals";
} = {}) {
	const stagesByName = {
		"Main Bracket": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [1, 2, 3, 4, 5, 6, 7, 8],
				settings: { consolationFinal: true },
			}),
		),
		Underground: playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [5, 6, 7, 8],
				settings: { groupCount: 1 },
			}),
		),
		"Underground Top Finals": playOut(
			createResolved({
				type: "single_elimination",
				seeding: [5, 6],
				settings: {},
			}),
			(one, two) => one > two,
		),
		"Underground Lower Finals": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [7, 8],
				settings: {},
			}),
		),
	};
	const data = mergeNamedStages(
		neverStarted ? R.omit(stagesByName, [neverStarted]) : stagesByName,
	);

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "round_robin",
						name: "Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-1] }],
					},
					{
						type: "single_elimination",
						name: "Underground Top Finals",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 1, placements: [1, 2] }],
					},
					{
						type: "single_elimination",
						name: "Underground Lower Finals",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 1, placements: [3, 4] }],
					},
				],
			},
			teams: [1, 2, 3, 4, 5, 6, 7, 8].map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

/**
 * First round losers (9-16) and quarterfinal losers (5-8) have an underground bracket each (lower id wins).
 * The top two of both play the same finals (higher id wins).
 */
function singleEliminationWithSharedUndergroundFinalsTournament() {
	const teamIds = Array.from({ length: 16 }, (_, i) => i + 1);

	const data = mergeNamedStages({
		"Main Bracket": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: teamIds,
				settings: { consolationFinal: true },
			}),
		),
		"First Round Underground": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [9, 10, 11, 12, 13, 14, 15, 16],
				settings: { consolationFinal: true },
			}),
		),
		"Quarterfinal Underground": playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [5, 6, 7, 8],
				settings: { groupCount: 1 },
			}),
		),
		"Underground Finals": playOut(
			createResolved({
				type: "single_elimination",
				seeding: [5, 6, 9, 10],
				settings: { consolationFinal: true },
			}),
			(one, two) => one > two,
		),
	});

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "single_elimination",
						name: "First Round Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-1] }],
					},
					{
						type: "round_robin",
						name: "Quarterfinal Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-2] }],
					},
					{
						type: "single_elimination",
						name: "Underground Finals",
						requiresCheckIn: false,
						settings: {},
						sources: [
							{ bracketIdx: 1, placements: [1, 2] },
							{ bracketIdx: 2, placements: [1, 2] },
						],
					},
				],
			},
			teams: teamIds.map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

/**
 * First round losers (9-16) play an underground bracket, its top two joining the quarterfinal losers (5-8)
 * in a second one. Lower id wins every match.
 */
function singleEliminationWithChainedUndergroundsTournament() {
	const teamIds = Array.from({ length: 16 }, (_, i) => i + 1);

	const data = mergeNamedStages({
		"Main Bracket": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: teamIds,
				settings: { consolationFinal: true },
			}),
		),
		"First Round Underground": playOutLowerIdWins(
			createResolved({
				type: "single_elimination",
				seeding: [9, 10, 11, 12, 13, 14, 15, 16],
				settings: { consolationFinal: true },
			}),
		),
		"Second Underground": playOutLowerIdWins(
			createResolved({
				type: "round_robin",
				seeding: [5, 6, 7, 8, 9, 10],
				settings: { groupCount: 1 },
			}),
		),
	});

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "single_elimination",
						name: "Main Bracket",
						requiresCheckIn: false,
						settings: {},
					},
					{
						type: "single_elimination",
						name: "First Round Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [{ bracketIdx: 0, placements: [-1] }],
					},
					{
						type: "round_robin",
						name: "Second Underground",
						requiresCheckIn: false,
						settings: {},
						sources: [
							{ bracketIdx: 0, placements: [-2] },
							{ bracketIdx: 1, placements: [1, 2] },
						],
					},
				],
			},
			teams: teamIds.map((id) =>
				tournamentCtxTeam(id, { startingBracketIdx: 0, seed: id }),
			),
		},
		data,
	});
}

function abDivisionsTournament() {
	let data = createResolved({
		type: "round_robin",
		seeding: [1, 2, 3, 4],
		abDivisions: [0, 1, 0, 1],
		settings: {
			groupCount: 1,
			hasAbDivisions: true,
		},
	});

	const winnerByMatchup: Record<string, number> = {
		"1-2": 1,
		"1-4": 1,
		"2-3": 2,
		"3-4": 3,
	};
	for (const match of data.match) {
		const a = match.opponent1!.id as number;
		const b = match.opponent2!.id as number;
		const key = a < b ? `${a}-${b}` : `${b}-${a}`;
		const winnerId = winnerByMatchup[key];
		invariant(winnerId, `unexpected matchup ${key}`);
		const loserScore = key === "2-3" || key === "3-4" ? 1 : 0;
		const winnerIsOpp1 = match.opponent1!.id === winnerId;
		data = Engine.reportResult(data, {
			matchId: match.id,
			scores: [winnerIsOpp1 ? 2 : loserScore, winnerIsOpp1 ? loserScore : 2],
			winnerSide: winnerIsOpp1 ? "opponent1" : "opponent2",
		}).data;
	}

	return testTournament({
		ctx: {
			settings: {
				bracketProgression: [
					{
						type: "round_robin",
						name: "AB RR",
						requiresCheckIn: false,
						settings: { hasAbDivisions: true },
					},
				],
			},
			teams: [
				tournamentCtxTeam(1, { abDivision: 0, seed: 1 }),
				tournamentCtxTeam(2, { abDivision: 1, seed: 2 }),
				tournamentCtxTeam(3, { abDivision: 0, seed: 3 }),
				tournamentCtxTeam(4, { abDivision: 1, seed: 4 }),
			],
		},
		data,
	});
}

function mergeNamedStages(stagesByName: Record<string, BracketData>) {
	const merged = mergeStages(...Object.values(stagesByName));
	const names = Object.keys(stagesByName);

	return {
		...merged,
		stage: merged.stage.map((stage, stageIdx) => ({
			...stage,
			name: names[stageIdx],
		})),
	};
}

function playOutLowerIdWins(data: BracketData) {
	return playOut(data, (one, two) => one < two);
}

/**
 * Plays every match of the bracket data, `opponent1Wins` deciding each match by team id.
 * `maxMatches` can be given to leave the bracket in progress.
 */
function playOut(
	data: BracketData,
	opponent1Wins: (opponent1Id: number, opponent2Id: number) => boolean,
	maxMatches = Number.POSITIVE_INFINITY,
) {
	let played = data;
	let playedCount = 0;

	while (playedCount < maxMatches) {
		const pending = played.match.find(
			(match) =>
				typeof match.opponent1?.id === "number" &&
				typeof match.opponent2?.id === "number" &&
				!match.winnerSide,
		);
		if (!pending) break;

		const winnerIsOpp1 = opponent1Wins(
			pending.opponent1!.id as number,
			pending.opponent2!.id as number,
		);
		played = Engine.reportResult(played, {
			matchId: pending.id,
			scores: [winnerIsOpp1 ? 2 : 0, winnerIsOpp1 ? 0 : 2],
			winnerSide: winnerIsOpp1 ? "opponent1" : "opponent2",
		}).data;
		playedCount++;
	}

	return played;
}

function standings(
	teams: Array<{ id: number; seed: number | null; placement: number }>,
): Standing[] {
	return teams.map(({ id, seed, placement }) => ({
		team: tournamentCtxTeam(id, { seed }),
		placement,
	}));
}
