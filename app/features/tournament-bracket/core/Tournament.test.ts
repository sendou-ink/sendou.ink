import { afterEach, describe, expect, test, vi } from "vitest";
import type {
	BracketData,
	GeneratedRound,
	MatchData,
} from "~/features/tournament-bracket/core/engine/types";
import { unwrap } from "~/utils/result";
import { toDBBoolean } from "~/utils/sql";
import * as Engine from "./engine";
import type * as Progression from "./Progression";
import { Tournament } from "./Tournament";
import {
	IN_THE_ZONE_32,
	PADDLING_POOL_255,
	PADDLING_POOL_257,
} from "./tests/mocks";
import { LUTI_S16_DIV_1 } from "./tests/mocks-luti";
import { SWIM_OR_SINK_167 } from "./tests/mocks-sos";
import {
	mergeStages,
	progressions,
	testTournament,
	tournamentCtxTeam,
} from "./tests/test-utils";

describe("Follow-up bracket progression", () => {
	const tournamentPP257 = new Tournament(PADDLING_POOL_257());
	const tournamentPP255 = new Tournament(PADDLING_POOL_255());
	const tournamentITZ32 = new Tournament(IN_THE_ZONE_32({}));
	const tournamentITZ32UndergroundWithoutCheckIn = new Tournament(
		IN_THE_ZONE_32({ undergroundRequiresCheckIn: false }),
	);
	const tournamentITZ32UndergroundWithoutCheckInWithCheckedOut = new Tournament(
		IN_THE_ZONE_32({
			undergroundRequiresCheckIn: false,
			hasCheckedOutTeam: true,
		}),
	);
	const tournamentLUTIS16Div1 = LUTI_S16_DIV_1();

	test("correct amount of teams in the top cut", () => {
		expect(tournamentPP257.brackets[1].previewSeeding?.length).toBe(18);
	});

	test("includes correct teams in the top cut", () => {
		for (const tournamentTeamId of [892, 882, 881]) {
			expect(
				tournamentPP257.brackets[1].previewSeeding?.some(
					(team) => team === tournamentTeamId,
				),
			).toBe(true);
		}
	});

	test("underground bracket includes a checked in team", () => {
		expect(
			tournamentPP257.brackets[2].previewSeeding?.some((team) => team === 902),
		).toBe(true);
	});

	test("underground bracket doesn't include a non checked in team", () => {
		expect(
			tournamentPP257.brackets[2].previewSeeding?.some((team) => team === 902),
		).toBe(true);
	});

	test("underground bracket includes checked in teams (DE->SE)", () => {
		expect(tournamentITZ32.brackets[1].previewSeeding?.length).toBe(4);
	});

	test("underground bracket includes all teams if does not require check in (DE->SE)", () => {
		expect(
			tournamentITZ32UndergroundWithoutCheckIn.brackets[1].previewSeeding
				?.length,
		).toBe(16);
	});

	test("underground bracket excludes checked out teams", () => {
		expect(
			tournamentITZ32UndergroundWithoutCheckInWithCheckedOut.brackets[1]
				.previewSeeding?.length,
		).toBe(15);
	});

	const AMOUNT_OF_WORSE_VS_BEST = 5;
	const AMOUNT_OF_BEST_VS_BEST = 1;
	const AMOUNT_OF_WORSE_VS_WORSE = 2;

	test("correct seed distribution in the top cut", () => {
		const rrPlacements = tournamentPP257.brackets[0].standings;

		let ACTUAL_AMOUNT_OF_WORSE_VS_BEST = 0;
		let ACTUAL_AMOUNT_OF_BEST_VS_BEST = 0;
		let ACTUAL_AMOUNT_OF_WORSE_VS_WORSE = 0;
		for (const match of tournamentPP257.brackets[1].data.match) {
			const opponent1 = rrPlacements.find(
				(placement) => placement.team.id === match.opponent1?.id,
			);
			const opponent2 = rrPlacements.find(
				(placement) => placement.team.id === match.opponent2?.id,
			);

			if (!opponent1 || !opponent2) {
				continue;
			}

			const placementDiff = opponent1.placement - opponent2.placement;
			if (placementDiff === 0 && opponent1.placement === 1) {
				ACTUAL_AMOUNT_OF_BEST_VS_BEST++;
			} else if (placementDiff === 0 && opponent1.placement === 10) {
				ACTUAL_AMOUNT_OF_WORSE_VS_WORSE++;
			} else {
				ACTUAL_AMOUNT_OF_WORSE_VS_BEST++;
			}
		}

		expect(
			ACTUAL_AMOUNT_OF_WORSE_VS_BEST,
			"Amount of worse vs best is incorrect",
		).toBe(AMOUNT_OF_WORSE_VS_BEST);
		expect(
			ACTUAL_AMOUNT_OF_WORSE_VS_WORSE,
			"Amount of worse vs worse is incorrect",
		).toBe(AMOUNT_OF_WORSE_VS_WORSE);
		expect(
			ACTUAL_AMOUNT_OF_BEST_VS_BEST,
			"Amount of best vs best is incorrect",
		).toBe(AMOUNT_OF_BEST_VS_BEST);
	});

	const validateNoRematches = (
		rrMatches: MatchData[],
		topCutMatches: MatchData[],
	) => {
		for (const topCutMatch of topCutMatches) {
			if (!topCutMatch.opponent1?.id || !topCutMatch.opponent2?.id) {
				continue;
			}

			for (const rrMatch of rrMatches) {
				if (
					rrMatch.opponent1?.id === topCutMatch.opponent1.id &&
					rrMatch.opponent2?.id === topCutMatch.opponent2.id
				) {
					throw new Error(
						`Rematch detected: ${rrMatch.opponent1.id} vs ${rrMatch.opponent2.id}`,
					);
				}
				if (
					rrMatch.opponent1?.id === topCutMatch.opponent2.id &&
					rrMatch.opponent2?.id === topCutMatch.opponent1.id
				) {
					throw new Error(
						`Rematch detected: ${rrMatch.opponent1.id} vs ${rrMatch.opponent2.id}`,
					);
				}
			}
		}
	};

	test("avoids rematches in RR -> SE (PP 257)", () => {
		const rrMatches = tournamentPP257.brackets[0].data.match;
		const topCutMatches = tournamentPP257.brackets[1].data.match;

		validateNoRematches(rrMatches, topCutMatches);
	});

	test("avoids rematches in RR -> SE (PP 255)", () => {
		const rrMatches = tournamentPP255.brackets[0].data.match;
		const topCutMatches = tournamentPP255.brackets[1].data.match;

		validateNoRematches(rrMatches, topCutMatches);
	});

	test("group rivals in the top cut can only meet in the final (PP 255)", () => {
		const rrStandings = tournamentPP255.brackets[0].standings;
		const topCut = tournamentPP255.brackets[1];

		const groupWinnerIds = rrStandings
			.filter((standing) => standing.placement === 1)
			.map((standing) => standing.team.id);
		expect(
			new Set(topCut.previewSeeding?.slice(0, groupWinnerIds.length)),
		).toEqual(new Set(groupWinnerIds));

		// with two teams advancing per group, both should land in opposite
		// halves of the bracket
		const firstRoundId = topCut.data.round[0].id;
		const matchCount = topCut.data.match.filter(
			(match) => match.roundId === firstRoundId,
		).length;
		const halfByTeamId = new Map<number, number>();
		for (const match of topCut.data.match) {
			if (match.roundId !== firstRoundId) continue;

			for (const id of [match.opponent1?.id, match.opponent2?.id]) {
				if (typeof id === "number") {
					halfByTeamId.set(id, match.number <= matchCount / 2 ? 0 : 1);
				}
			}
		}

		const groupIds = new Set(rrStandings.map((standing) => standing.groupId));
		for (const groupId of groupIds) {
			const groupTeamIds = (topCut.previewSeeding ?? []).filter(
				(teamId) =>
					rrStandings.find((standing) => standing.team.id === teamId)
						?.groupId === groupId,
			);

			expect(groupTeamIds).toHaveLength(2);
			expect(halfByTeamId.get(groupTeamIds[0])).not.toBe(
				halfByTeamId.get(groupTeamIds[1]),
			);
		}
	});

	test("initializes an unstarted DE + underground tournament with exactly 2 teams", () => {
		const tournament = testTournament({
			ctx: {
				settings: {
					bracketProgression: progressions.doubleEliminationWithUnderground,
				},
				teams: [tournamentCtxTeam(1), tournamentCtxTeam(2)],
			},
		});

		expect(tournament.brackets).toHaveLength(2);
	});

	test("avoids rematches in RR -> SE (LUTI S16 Div 1) - avoid as long as possible", () => {
		const groupsMatches = tournamentLUTIS16Div1.brackets[0].data.match;
		const topCutMatches = tournamentLUTIS16Div1.brackets[1].data.match;

		const topHalfTeams = topCutMatches
			.slice(0, 2)
			.flatMap((match) => [match.opponent1, match.opponent2]);
		const bottomHalfTeams = topCutMatches
			.slice(2, 4)
			.flatMap((match) => [match.opponent1, match.opponent2]);

		for (const half of [topHalfTeams, bottomHalfTeams]) {
			for (const team of half) {
				if (!team?.id) {
					throw new Error("Unexpected no team in the test data");
				}

				for (const otherTeam of half) {
					if (!otherTeam || otherTeam.id === team.id) {
						continue;
					}

					if (
						groupsMatches.some(
							(match) =>
								match.opponent1?.id === team.id &&
								match.opponent2?.id === otherTeam.id,
						)
					) {
						throw new Error(
							`Teams would meet each other earlier than necessary: ${team.id} vs ${otherTeam.id}`,
						);
					}
				}
			}
		}
	});
});

describe("Bracket progression override", () => {
	test("handles no override", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167(),
		});

		expect(tournament.brackets[1].participantTournamentTeamIds).toHaveLength(
			11,
		);
		expect(tournament.brackets[2].participantTournamentTeamIds).toHaveLength(
			11,
		);
		expect(tournament.brackets[3].participantTournamentTeamIds).toHaveLength(
			11,
		);
		expect(tournament.brackets[4].participantTournamentTeamIds).toHaveLength(
			11,
		);
	});

	test("overrides causing the team to go to another bracket", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(
			tournament.brackets[1].participantTournamentTeamIds.includes(14809),
		).toBeTruthy();
	});

	test("overrides causing the team not to go to their original bracket", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(
			tournament.brackets[2].participantTournamentTeamIds.includes(14809),
		).toBeFalsy();
	});

	test("destinationBracketIdx = -1 eliminates the team", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: -1,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(tournament.brackets[1].participantTournamentTeamIds).toHaveLength(
			11,
		);
		expect(tournament.brackets[2].participantTournamentTeamIds).toHaveLength(
			10,
		);
		expect(tournament.brackets[3].participantTournamentTeamIds).toHaveLength(
			11,
		);
		expect(tournament.brackets[4].participantTournamentTeamIds).toHaveLength(
			11,
		);
	});

	test("override teams seeded at the end", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(tournament.brackets[1].previewSeeding?.at(-1)).toBe(14809);
	});

	test("if redundant override, still in the right bracket", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: 2,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(
			tournament.brackets[2].participantTournamentTeamIds.includes(14809),
		).toBeTruthy();
	});

	test("redundants override does not affect the seed", () => {
		const tournamentTeamId = 14735;
		const tournament = new Tournament({
			...SWIM_OR_SINK_167(),
		});
		const tournamentWOverride = new Tournament({
			...SWIM_OR_SINK_167([
				{
					tournamentTeamId,
					destinationBracketIdx: 2,
					sourceBracketIdx: 0,
				},
			]),
		});

		const seedingIdx =
			tournament.brackets[2].previewSeeding?.indexOf(tournamentTeamId);
		const seedingIdxWOverride =
			tournamentWOverride.brackets[2].previewSeeding?.indexOf(tournamentTeamId);

		expect(typeof seedingIdx === "number").toBeTruthy();
		expect(seedingIdx).toBe(seedingIdxWOverride);
	});

	// note there is also logic for avoiding replays
	test("override teams seeded according to their placement in the source bracket", () => {
		const tournament = new Tournament({
			...SWIM_OR_SINK_167([
				// throw these to different brackets to avoid replays
				{
					tournamentTeamId: 14657,
					destinationBracketIdx: 2,
					sourceBracketIdx: 0,
				},
				{
					tournamentTeamId: 14800,
					destinationBracketIdx: 2,
					sourceBracketIdx: 0,
				},
				{
					tournamentTeamId: 14743,
					destinationBracketIdx: 2,
					sourceBracketIdx: 0,
				},
				// ---
				{
					tournamentTeamId: 14737,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
				{
					tournamentTeamId: 14809,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
				{
					tournamentTeamId: 14796,
					destinationBracketIdx: 1,
					sourceBracketIdx: 0,
				},
			]),
		});

		expect(tournament.brackets[1].previewSeeding?.at(-3)).toBe(14809);
		expect(tournament.brackets[1].previewSeeding?.at(-2)).toBe(14796);
		expect(tournament.brackets[1].previewSeeding?.at(-1)).toBe(14737);
	});
});

describe("Adjusting team starting bracket", () => {
	const createTournament = (teamStartingBracketIdx: (number | null)[]) => {
		return testTournament({
			ctx: {
				teams: teamStartingBracketIdx.map((startingBracketIdx, i) =>
					tournamentCtxTeam(i + 1, { startingBracketIdx }),
				),
				settings: {
					bracketProgression: progressions.manyStartBrackets,
				},
			},
		});
	};

	test("defaults to bracket idx = 0", () => {
		const tournament = createTournament([null, null, null, null]);

		expect(tournament.brackets[0].participantTournamentTeamIds).toHaveLength(4);
	});

	test("setting starting bracket idx has an effect", () => {
		const tournament = createTournament([0, 0, 1, 1]);

		expect(tournament.brackets[0].participantTournamentTeamIds).toHaveLength(2);
		expect(tournament.brackets[1].participantTournamentTeamIds).toHaveLength(2);
	});

	test("leaves dropped out teams out of an unstarted starting bracket", () => {
		const tournament = testTournament({
			ctx: {
				teams: [0, 0, 1, 1, 1].map((startingBracketIdx, i) =>
					tournamentCtxTeam(i + 1, {
						startingBracketIdx,
						droppedOut: toDBBoolean(i + 1 === 5),
					}),
				),
				settings: {
					bracketProgression: progressions.manyStartBrackets,
				},
			},
		});

		expect(tournament.brackets[1].participantTournamentTeamIds).toEqual([3, 4]);
		expect(tournament.eligibleTeamsCountOfBracket(1)).toBe(2);
	});

	test("handles too high bracket idx gracefully", () => {
		const tournament = createTournament([0, 0, 0, 10]);

		expect(tournament.brackets[0].participantTournamentTeamIds).toHaveLength(4);
	});

	test("handles bracket idx is not a valid starting bracket idx gracefully", () => {
		// 2 is not valid because it is a follow-up bracket
		const tournament = createTournament([0, 0, 0, 2]);

		expect(tournament.brackets[0].participantTournamentTeamIds).toHaveLength(4);
	});

	test.each([
		{ why: "valid starting bracket", startingBracketIdx: 1, expected: 1 },
		{ why: "missing", startingBracketIdx: null, expected: 0 },
		{ why: "too high", startingBracketIdx: 10, expected: 0 },
		{ why: "follow-up bracket", startingBracketIdx: 2, expected: 0 },
	])(
		"startingBracketIdxOfTeam resolves $why index to $expected",
		({ startingBracketIdx, expected }) => {
			const tournament = createTournament([startingBracketIdx]);

			expect(tournament.startingBracketIdxOfTeam(tournament.ctx.teams[0])).toBe(
				expected,
			);
		},
	);
});

describe("eligibleTeamIdsOfBracket", () => {
	const notCheckedIn = (teamId: number) =>
		tournamentCtxTeam(teamId, { checkIns: [] });

	test("includes teams not checked in for the starting bracket", () => {
		const tournament = testTournament({
			ctx: {
				teams: [tournamentCtxTeam(1), tournamentCtxTeam(2), notCheckedIn(3)],
			},
		});

		expect(tournament.eligibleTeamIdsOfBracket(0)).toEqual([1, 2, 3]);
	});

	test("includes only teams starting in the bracket when there are many starting brackets", () => {
		const tournament = testTournament({
			ctx: {
				teams: [
					tournamentCtxTeam(1, { startingBracketIdx: 0 }),
					tournamentCtxTeam(2, { startingBracketIdx: 1 }),
					notCheckedIn(3),
				],
				settings: {
					bracketProgression: progressions.manyStartBrackets,
				},
			},
		});

		expect(tournament.eligibleTeamIdsOfBracket(0)).toEqual([1, 3]);
		expect(tournament.eligibleTeamIdsOfBracket(1)).toEqual([2]);
	});

	test("counts a team with an invalid starting bracket idx in the first bracket", () => {
		const tournament = testTournament({
			ctx: {
				teams: [
					tournamentCtxTeam(1, { startingBracketIdx: 0 }),
					tournamentCtxTeam(2, { startingBracketIdx: 1 }),
					tournamentCtxTeam(3, { startingBracketIdx: 2 }),
				],
				settings: {
					bracketProgression: progressions.manyStartBrackets,
				},
			},
		});

		expect(tournament.eligibleTeamIdsOfBracket(0)).toEqual([1, 3]);
	});
});

describe("League divisions", () => {
	const leagueTournament = (isLeague = true) =>
		testTournament({
			ctx: {
				teams: [0, 0, 0, 2].map((startingBracketIdx, i) =>
					tournamentCtxTeam(i + 1, { startingBracketIdx }),
				),
				settings: {
					isLeague,
					bracketProgression: progressions.league,
				},
			},
		});

	test("every starting bracket is a division", () => {
		expect(leagueTournament().leagueDivisions.map((div) => div.idx)).toEqual([
			0, 2,
		]);
	});

	test("has no divisions when not a league", () => {
		expect(leagueTournament(false).leagueDivisions).toEqual([]);
	});

	test("playoffs belong to the division they are sourced from", () => {
		expect(leagueTournament().leagueDivisionOfBracket(3)).toBe(2);
	});

	test("brackets of a division exclude the other divisions'", () => {
		expect(
			leagueTournament()
				.visibleBracketsMetaOfDivision(2)
				.map((bracket) => bracket.name),
		).toEqual(["Division 2", "Division 2 Playoffs"]);
	});

	test("every bracket is shown when no division is selected", () => {
		expect(leagueTournament().visibleBracketsMetaOfDivision(null)).toHaveLength(
			4,
		);
	});

	test("teams of a division are the ones starting in it", () => {
		expect(leagueTournament().teamsCountOfBracket(0)).toBe(3);
		expect(leagueTournament().teamsCountOfBracket(2)).toBe(1);
	});
});

describe("Resolving the team a user is a member of", () => {
	const USER_ID = 1;

	const tournamentWithTeams = (
		teams: Array<{ id: number; createdAt: Temporal.Instant }>,
		latestTeamIdByDuplicatedUserId: Record<number, number> = {},
	) =>
		testTournament({
			ctx: {
				teams: teams.map((team) =>
					tournamentCtxTeam(team.id, {
						createdAt: team.createdAt,
						memberUserIds: [USER_ID],
					}),
				),
				latestTeamIdByDuplicatedUserId,
			},
		});

	test("resolves the only team the user is a member of", () => {
		const tournament = tournamentWithTeams([
			{ id: 1, createdAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000) },
		]);

		expect(tournament.teamMemberOfByUser({ id: USER_ID })?.id).toBe(1);
	});

	test("resolves the team the user joined most recently when on many teams", () => {
		// e.g. the user's first team dropped out and the organizer added them to an
		// older team afterwards
		const tournament = tournamentWithTeams(
			[
				{ id: 1, createdAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000) },
				{
					id: 2,
					createdAt: Temporal.Instant.fromEpochMilliseconds(100 * 1000),
				},
			],
			{ [USER_ID]: 1 },
		);

		expect(tournament.teamMemberOfByUser({ id: USER_ID })?.id).toBe(1);
	});

	test("falls back to the first team when the most recently joined one is not visible", () => {
		const tournament = tournamentWithTeams(
			[
				{ id: 1, createdAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000) },
				{ id: 2, createdAt: Temporal.Instant.fromEpochMilliseconds(2 * 1000) },
			],
			{ [USER_ID]: 3 },
		);

		expect(tournament.teamMemberOfByUser({ id: USER_ID })?.id).toBe(1);
	});

	test("returns null if the user is not a member of any team", () => {
		const tournament = tournamentWithTeams([
			{ id: 1, createdAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000) },
		]);

		expect(tournament.teamMemberOfByUser({ id: USER_ID + 1 })).toBeNull();
	});
});

describe("teamMemberOfProgressStatus in swiss", () => {
	const teamsWithMembers = [1, 2, 3, 4].map((teamId) =>
		tournamentCtxTeam(teamId, { memberUserIds: [100 + teamId] }),
	);

	test("resolves an early advanced team as waiting for the follow-up bracket", () => {
		const data = playOutEarlyAdvanceSwiss(progressions.swissEarlyAdvance);

		const tournament = testTournament({
			data,
			ctx: {
				settings: { bracketProgression: progressions.swissEarlyAdvance },
				teams: teamsWithMembers,
			},
		});

		expect(
			tournament.bracketByIdx(1)?.previewSeeding,
			"test setup: the advanced team should be in the top cut preview",
		).toContain(1);
		expect(tournament.teamMemberOfProgressStatus({ id: 101 })?.type).toBe(
			"WAITING_FOR_BRACKET",
		);
	});

	test("resolves a dropped out team's status as thanks for playing", () => {
		const data = Engine.create({
			type: "swiss",
			seeding: [1, 2, 3, 4],
			settings: {},
		});
		finishPendingMatches(data);

		const tournament = testTournament({
			data,
			ctx: {
				settings: { bracketProgression: progressions.swissOneGroup },
				teams: [1, 2, 3, 4].map((teamId) =>
					tournamentCtxTeam(teamId, {
						memberUserIds: [100 + teamId],
						droppedOut: toDBBoolean(teamId === 4),
					}),
				),
			},
		});

		expect(tournament.teamMemberOfProgressStatus({ id: 104 })?.type).toBe(
			"THANKS_FOR_PLAYING",
		);
	});
});

describe("matchContextNamesById", () => {
	test("names a single group swiss match without a double space", () => {
		const data = Engine.create({
			type: "swiss",
			seeding: [1, 2, 3, 4],
			settings: {},
		});

		const tournament = testTournament({
			data,
			ctx: { settings: { bracketProgression: progressions.swissOneGroup } },
		});

		const names = tournament.matchContextNamesById(data.match[1].id);

		expect({
			roundName: names.roundName,
			roundNameWithoutMatchIdentifier: names.roundNameWithoutMatchIdentifier,
		}).toEqual({
			roundName: "Swiss 1.2",
			roundNameWithoutMatchIdentifier: "Swiss 1",
		});
	});
});

describe("teamMemberOfProgressStatus with a follow-up bracket check-in", () => {
	const teamsWithMembers = [1, 2, 3, 4].map((teamId) =>
		tournamentCtxTeam(teamId, { memberUserIds: [100 + teamId] }),
	);

	const progressionStartingIn = (
		minutes: number,
	): Progression.ParsedBracket[] => [
		{
			...progressions.swissEarlyAdvance[0],
		},
		{
			...progressions.swissEarlyAdvance[1],
			requiresCheckIn: true,
			startTime: Temporal.Now.instant().add({ minutes }),
		},
	];

	const progressStatusWithFollowUpIn = (minutes: number) => {
		const bracketProgression = progressionStartingIn(minutes);

		return testTournament({
			data: playOutEarlyAdvanceSwiss(bracketProgression),
			ctx: { settings: { bracketProgression }, teams: teamsWithMembers },
		}).teamMemberOfProgressStatus({ id: 101 });
	};

	test("asks for the check-in once the bracket's check-in has opened", () => {
		expect(progressStatusWithFollowUpIn(30)).toEqual({
			type: "CHECKIN",
			bracketIdx: 1,
		});
	});

	test("waits for the bracket while its check-in has yet to open", () => {
		expect(progressStatusWithFollowUpIn(3 * 60)).toEqual({
			type: "WAITING_FOR_BRACKET",
			bracketIdx: 1,
			awaitsCheckIn: true,
		});
	});
});

describe("followUpBracketStartsSameDay", () => {
	const teamsWithMembers = [1, 2, 3, 4].map((teamId) =>
		tournamentCtxTeam(teamId, { memberUserIds: [100 + teamId] }),
	);

	/** Swiss played out, started `startedHoursAgo` hours ago, the early advanced team 1 waiting for B1. */
	const tournamentWaitingForB1 = ({
		b1StartsInHours,
		startedHoursAgo = 2,
	}: {
		b1StartsInHours: number | null;
		startedHoursAgo?: number;
	}) => {
		const bracketProgression: Progression.ParsedBracket[] = [
			progressions.swissEarlyAdvance[0],
			{
				...progressions.swissEarlyAdvance[1],
				startTime:
					b1StartsInHours === null
						? undefined
						: Temporal.Now.instant().add({ hours: b1StartsInHours }),
			},
		];
		const data = playOutEarlyAdvanceSwiss(bracketProgression);
		data.stage[0].createdAt = Temporal.Now.instant().subtract({
			hours: startedHoursAgo,
		});

		return testTournament({
			data,
			ctx: { settings: { bracketProgression }, teams: teamsWithMembers },
		});
	};

	test.each([
		{ why: "no start time of its own", b1StartsInHours: null, expected: true },
		{ why: "starts later the same day", b1StartsInHours: 3, expected: true },
		{ why: "starts the next day", b1StartsInHours: 20, expected: false },
	])("$why -> $expected", ({ b1StartsInHours, expected }) => {
		expect(
			tournamentWaitingForB1({ b1StartsInHours }).followUpBracketStartsSameDay(
				1,
			),
		).toBe(expected);
	});

	test("measures the gap from the latest bracket start, not from now", () => {
		expect(
			tournamentWaitingForB1({
				b1StartsInHours: 8,
				startedHoursAgo: 6,
			}).followUpBracketStartsSameDay(1),
		).toBe(false);
	});

	test("is false for a starting bracket", () => {
		expect(
			tournamentWaitingForB1({
				b1StartsInHours: null,
			}).followUpBracketStartsSameDay(0),
		).toBe(false);
	});

	test("the waited on bracket is part of the waiting status", () => {
		expect(
			tournamentWaitingForB1({
				b1StartsInHours: null,
			}).teamMemberOfProgressStatus({ id: 101 }),
		).toEqual({ type: "WAITING_FOR_BRACKET", bracketIdx: 1 });
	});
});

describe("follow-up bracket check-in shared between brackets", () => {
	const DAY_2_START = Temporal.Instant.fromEpochMilliseconds(
		1_790_528_400 * 1000,
	);

	const progressionWithBetaStartingAt = (
		betaStartTime: Temporal.Instant,
	): Progression.ParsedBracket[] => [
		{
			name: "Groups",
			type: "round_robin",
			requiresCheckIn: false,
			settings: {},
		},
		{
			name: "Alpha",
			type: "single_elimination",
			requiresCheckIn: true,
			startTime: DAY_2_START,
			settings: {},
			sources: [{ bracketIdx: 0, placements: [1, 2] }],
		},
		{
			name: "Beta",
			type: "single_elimination",
			requiresCheckIn: true,
			startTime: betaStartTime,
			settings: {},
			sources: [{ bracketIdx: 0, placements: [3, 4] }],
		},
	];

	const alphaAfterMovingBetaTeamThere = (betaStartTime: Temporal.Instant) => {
		const data = Engine.create({
			type: "round_robin",
			seeding: [1, 2, 3, 4],
			settings: { groupCount: 1 },
		});
		finishPendingMatches(data);
		const bracketProgression = progressionWithBetaStartingAt(betaStartTime);

		const betaTeamId = testTournament({
			data,
			ctx: { settings: { bracketProgression } },
		}).bracketByIdx(2)!.teamsPendingCheckIn![0];

		const alpha = testTournament({
			data,
			ctx: {
				settings: { bracketProgression },
				teams: [1, 2, 3, 4].map((teamId) =>
					tournamentCtxTeam(teamId, {
						checkIns: [
							{
								checkedInAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000),
								bracketIdx: null,
								isCheckOut: 0,
							},
							...(teamId === betaTeamId
								? [
										{
											checkedInAt: Temporal.Instant.fromEpochMilliseconds(
												2 * 1000,
											),
											bracketIdx: 2,
											isCheckOut: 0 as const,
										},
									]
								: []),
						],
					}),
				),
				bracketProgressionOverrides: [
					{
						sourceBracketIdx: 0,
						destinationBracketIdx: 1,
						tournamentTeamId: betaTeamId,
					},
				],
			},
		}).bracketByIdx(1)!;

		return { alpha, betaTeamId };
	};

	test("keeps the check-in of a team moved to a bracket starting at the same time", () => {
		const { alpha, betaTeamId } = alphaAfterMovingBetaTeamThere(DAY_2_START);

		expect(alpha.previewSeeding).toContain(betaTeamId);
		expect(alpha.teamsPendingCheckIn).not.toContain(betaTeamId);
	});

	test("requires a new check-in from a team moved to a bracket starting at a different time", () => {
		const { alpha, betaTeamId } = alphaAfterMovingBetaTeamThere(
			DAY_2_START.add({ hours: 1 }),
		);

		expect(alpha.previewSeeding).not.toContain(betaTeamId);
		expect(alpha.teamsPendingCheckIn).toContain(betaTeamId);
	});
});

describe("follow-up bracket preview before its check-in opens", () => {
	const finalsStartingIn = (minutes: number) => {
		const data = Engine.create({
			type: "round_robin",
			seeding: [1, 2, 3, 4],
			settings: { groupCount: 1 },
		});
		finishPendingMatches(data);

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
							name: "Finals",
							type: "single_elimination",
							requiresCheckIn: true,
							startTime: Temporal.Now.instant().add({ minutes }),
							settings: {},
							sources: [{ bracketIdx: 0, placements: [1, 2, 3] }],
						},
					],
				},
				teams: [1, 2, 3, 4].map((teamId) =>
					tournamentCtxTeam(teamId, {
						checkIns: [
							{
								checkedInAt: Temporal.Instant.fromEpochMilliseconds(1 * 1000),
								bracketIdx: null,
								isCheckOut: 0,
							},
							...(teamId === 1
								? [
										{
											checkedInAt: Temporal.Instant.fromEpochMilliseconds(
												2 * 1000,
											),
											bracketIdx: 1,
											isCheckOut: 0 as const,
										},
									]
								: []),
						],
					}),
				),
			},
		});

		return { tournament, finals: tournament.bracketByIdx(1)! };
	};

	test("previews every team headed to the bracket", () => {
		const { finals } = finalsStartingIn(24 * 60);

		expect(finals.previewSeeding).toHaveLength(3);
	});

	test("keeps the teams not checked in pending check-in", () => {
		const { finals } = finalsStartingIn(24 * 60);

		expect(finals.teamsPendingCheckIn).toHaveLength(2);
	});

	test("counts each team of the bracket once", () => {
		const { tournament } = finalsStartingIn(24 * 60);

		expect(tournament.eligibleTeamsCountOfBracket(1)).toBe(3);
	});

	test("previews only the checked in teams once its check-in is open", () => {
		const { tournament, finals } = finalsStartingIn(30);

		expect(finals.previewSeeding).toEqual([1]);
		expect(tournament.eligibleTeamsCountOfBracket(1)).toBe(3);
	});
});

describe("at the exact start time", () => {
	const startsAt = Temporal.Instant.from("2027-01-15T12:00:00Z");

	afterEach(() => {
		vi.useRealTimers();
	});

	test("registration and the regular check-in have closed", () => {
		vi.useFakeTimers({ now: startsAt.epochMilliseconds });
		const tournament = testTournament({ ctx: { startsAt } });

		expect(tournament.registrationOpen).toBe(false);
		expect(tournament.regularCheckInIsOpen).toBe(false);
	});
});

describe("canCheckInToBracket", () => {
	const twoDivisionTournamentStartingIn = (minutes: number) => {
		const division = (name: string): Progression.ParsedBracket => ({
			name,
			type: "single_elimination",
			requiresCheckIn: false,
			settings: {},
		});

		return testTournament({
			ctx: {
				startsAt: Temporal.Now.instant().add({ minutes }),
				settings: {
					bracketProgression: [division("Division 1"), division("Division 2")],
				},
				teams: [1, 2, 3, 4].map((teamId) =>
					tournamentCtxTeam(teamId, {
						checkIns: [],
						memberUserIds: [100 + teamId],
						startingBracketIdx: 1,
					}),
				),
			},
		});
	};

	test.each([
		{ why: "while the regular check-in is open", minutes: 30 },
		{ why: "after the regular check-in has ended", minutes: -5 },
	])("refuses a second division's bracket $why", ({ minutes }) => {
		const tournament = twoDivisionTournamentStartingIn(minutes);

		expect(tournament.bracketMetaByIdx(1)?.teamsPendingCheckIn).toContain(1);
		expect(tournament.canCheckInToBracket(1, { id: 101 })).toBe(false);
	});
});

describe("Swiss early advance bracket sourcing", () => {
	const progressionWithConsolation: Progression.ParsedBracket[] = [
		{
			name: "Main Bracket",
			type: "swiss",
			requiresCheckIn: false,
			settings: { advanceThreshold: 3 },
		},
		{
			name: "Top Cut",
			type: "single_elimination",
			requiresCheckIn: false,
			settings: {},
			sources: [{ bracketIdx: 0, placements: [] }],
		},
		{
			name: "Consolation",
			type: "single_elimination",
			requiresCheckIn: false,
			settings: {},
			sources: [{ bracketIdx: 0, placements: [2, 3, 4] }],
		},
	];

	test("sources a consolation bracket by its placements instead of the advance threshold", () => {
		const data = playOutEarlyAdvanceSwiss(progressionWithConsolation);

		const tournament = testTournament({
			data,
			ctx: { settings: { bracketProgression: progressionWithConsolation } },
		});

		expect(
			tournament.bracketByIdx(1)?.previewSeeding,
			"test setup: the swiss winner should be in the top cut",
		).toContain(1);
		expect(
			tournament.bracketByIdx(2)?.previewSeeding,
			"the swiss winner advanced to the top cut and should not also be in the consolation bracket",
		).not.toContain(1);
	});
});

describe("teamById division seeds", () => {
	test("assigns unique seeds within a division when a late registrant has null startingBracketIdx", () => {
		const tournament = testTournament({
			ctx: {
				settings: {
					bracketProgression: [
						{
							name: "Div A",
							type: "round_robin",
							requiresCheckIn: false,
							settings: {},
						},
						{
							name: "Div B",
							type: "round_robin",
							requiresCheckIn: false,
							settings: {},
						},
					],
				},
				teams: [
					// DB query orders by seed ASC which puts NULL seeds first in SQLite
					tournamentCtxTeam(5, {
						seed: null,
						startingBracketIdx: null,
						createdAt: Temporal.Instant.fromEpochMilliseconds(5 * 1000),
					}),
					tournamentCtxTeam(1, { seed: 1, startingBracketIdx: 0 }),
					tournamentCtxTeam(2, { seed: 2, startingBracketIdx: 0 }),
					tournamentCtxTeam(3, { seed: 3, startingBracketIdx: 1 }),
					tournamentCtxTeam(4, { seed: 4, startingBracketIdx: 1 }),
				],
			},
		});

		const divATeamSeeds = [1, 2, 5].map(
			(teamId) => tournament.teamById(teamId)?.seed,
		);

		expect(new Set(divATeamSeeds).size).toBe(3);
	});
});

/** 4 teams, 5 rounds, advance threshold 3. Team 1 wins rounds 1-3 locking their spot, after which the pairing excludes them. */
function playOutEarlyAdvanceSwiss(
	progression: Progression.ParsedBracket[],
): BracketData {
	const data = Engine.create({
		type: "swiss",
		seeding: [1, 2, 3, 4],
		settings: { advanceThreshold: 3 },
	});
	const groupId = data.group[0].id;

	finishPendingMatches(data);
	for (let roundNumber = 2; roundNumber <= 5; roundNumber++) {
		const bracket = testTournament({
			data,
			ctx: { settings: { bracketProgression: progression } },
		}).bracketByIdx(0)!;
		const generated = Engine.generateRound(bracket.data, {
			groupId,
			standings: bracket.standings,
			settings: bracket.settings,
		});
		if (!generated.ok) break;
		appendGeneratedRound(data, unwrap(generated));
		finishPendingMatches(data);
	}

	return data;
}

/** Finishes every pending match, team 1 always winning theirs and otherwise the home side. */
function finishPendingMatches(data: BracketData) {
	for (const match of data.match) {
		if (match.winnerSide !== null || !match.opponent2) continue;

		match.winnerSide = match.opponent2.id === 1 ? "opponent2" : "opponent1";
	}
}

function appendGeneratedRound(data: BracketData, round: GeneratedRound) {
	let id = Math.max(...data.match.map((match) => match.id)) + 1;
	for (const match of round.matches) {
		data.match.push({
			id: id++,
			stageId: data.stage[0].id,
			groupId: round.groupId,
			roundId: round.roundId,
			number: match.number,
			opponent1: match.opponent1,
			opponent2: match.opponent2,
			winnerSide: null,
		});
	}
}

describe("matchCanBeReopened", () => {
	const semifinalsPlayed = () => {
		let data = Engine.create({
			type: "single_elimination",
			seeding: [1, 2, 3, 4],
			settings: null,
		});
		data = {
			...data,
			round: data.round.map((round) => ({
				...round,
				maps: { count: 1, type: "BEST_OF" as const },
			})),
		};
		// semifinals 1 vs 4 and 2 vs 3
		for (const winnerTeamId of [1, 2]) {
			data = Engine.reportGameResult(data, {
				matchId: matchOfTeams(data, winnerTeamId, 5 - winnerTeamId).id,
				winnerTeamId,
			}).data;
		}

		return data;
	};

	const matchOfTeams = (data: BracketData, oneId: number, twoId: number) =>
		data.match.find((match) => {
			const ids = [match.opponent1?.id, match.opponent2?.id];
			return ids.includes(oneId) && ids.includes(twoId);
		})!;

	const canReopenSemifinal = (data: BracketData) =>
		testTournament({
			data,
			ctx: {
				settings: { bracketProgression: progressions.singleElimination },
			},
		}).matchCanBeReopened(matchOfTeams(data, 1, 4).id);

	test("true while the final has not been started", () => {
		expect(canReopenSemifinal(semifinalsPlayed())).toBe(true);
	});

	test("false once the final was ended without games", () => {
		const data = semifinalsPlayed();

		expect(
			canReopenSemifinal(
				Engine.endSet(data, {
					matchId: matchOfTeams(data, 1, 2).id,
					winnerTeamId: 2,
				}).data,
			),
		).toBe(false);
	});
});

describe("canReportAnyScore", () => {
	const authorId = 1;
	const organizerId = 2;
	const streamerId = 3;
	const outsiderId = 4;

	const tournament = testTournament({
		ctx: {
			permissions: {
				ADMIN: [authorId],
				ORGANIZE: [authorId, organizerId],
				MANAGE_MATCHES: [authorId, organizerId, streamerId],
				REPORT_SCORES: [authorId, organizerId, streamerId],
				EDIT_EVENT_INFO: [authorId],
				EDIT_IN_GAME_NAMES: [],
			},
		},
	});

	test.each([
		{ why: "author", userId: authorId, expected: true },
		{ why: "organizer", userId: organizerId, expected: true },
		{ why: "streamer", userId: streamerId, expected: true },
		{ why: "outsider", userId: outsiderId, expected: false },
		{ why: "logged out", userId: undefined, expected: false },
	])("$why: $expected", ({ userId, expected }) => {
		expect(
			tournament.canReportAnyScore(
				userId === undefined ? undefined : { id: userId },
			),
		).toBe(expected);
	});
});

describe("Follow-up bracket teams after a drop out moved the standings", () => {
	// groups -> Redemption (3rd & 4th) -> Top Cut (top 2 of the groups and of Redemption)
	const redemptionPlayedThenRunnerUpDropped = () => {
		let groups = Engine.create({
			type: "round_robin",
			seeding: [1, 2, 3, 4],
			settings: { teamsPerGroup: 4 },
		});
		for (const match of groups.match) {
			groups = Engine.reportResult(groups, {
				matchId: match.id,
				scores: match.opponent1!.id! < match.opponent2!.id! ? [2, 0] : [0, 2],
				winnerSide:
					match.opponent1!.id! < match.opponent2!.id!
						? "opponent1"
						: "opponent2",
			}).data;
		}

		const redemption = Engine.create({
			type: "single_elimination",
			seeding: [3, 4],
			settings: null,
		});

		return testTournament({
			data: mergeStages(
				groups,
				Engine.reportResult(redemption, {
					matchId: redemption.match[0].id,
					scores: [2, 0],
					winnerSide: "opponent1",
				}).data,
			),
			ctx: {
				settings: { bracketProgression: progressions.multiSourceTopCut },
				teams: [1, 2, 3, 4].map((teamId) =>
					tournamentCtxTeam(teamId, {
						seed: teamId,
						droppedOut: toDBBoolean(teamId === 2),
					}),
				),
			},
		});
	};

	test("a team playing Redemption is not also taken straight from the groups", () => {
		const topCut = redemptionPlayedThenRunnerUpDropped().bracketByIdx(2)!;

		expect(topCut.previewSeeding?.toSorted()).toEqual([1, 3, 4]);
	});
});

describe("canAddNewSubPostAsOrganizer", () => {
	const startsInAnHour = Temporal.Now.instant().add({ hours: 1 });
	const anHourAgo = Temporal.Now.instant().subtract({ hours: 1 });
	const settings = { bracketProgression: progressions.singleElimination };

	const playedFinal = () => {
		const final = Engine.create({
			type: "single_elimination",
			seeding: [1, 2],
			settings: null,
		});

		return Engine.reportResult(final, {
			matchId: final.match[0].id,
			scores: [2, 0],
			winnerSide: "opponent1",
		}).data;
	};

	test.each([
		{
			why: "registration open",
			args: { ctx: { startsAt: startsInAnHour, settings } },
			forPlayers: true,
			expected: true,
		},
		{
			why: "registration closed ahead of the start",
			args: {
				ctx: {
					startsAt: startsInAnHour,
					settings: { ...settings, regClosesAt: anHourAgo },
				},
			},
			forPlayers: false,
			expected: true,
		},
		{
			why: "tournament underway",
			args: { ctx: { startsAt: anHourAgo, settings } },
			forPlayers: true,
			expected: true,
		},
		{
			why: "every match played but not finalized",
			args: { data: playedFinal(), ctx: { startsAt: anHourAgo, settings } },
			forPlayers: true,
			expected: false,
		},
		{
			why: "finalized",
			args: { ctx: { startsAt: anHourAgo, settings, isFinalized: 1 } },
			forPlayers: false,
			expected: false,
		},
		{
			why: "subs disabled",
			args: {
				ctx: {
					startsAt: startsInAnHour,
					settings: { ...settings, enableSubs: false },
				},
			},
			forPlayers: false,
			expected: false,
		},
		{
			why: "invitational",
			args: {
				ctx: {
					startsAt: startsInAnHour,
					settings: { ...settings, isInvitational: true },
				},
			},
			forPlayers: false,
			expected: false,
		},
	] as const)("$why: $expected", ({ args, forPlayers, expected }) => {
		const tournament = testTournament(args);

		expect(tournament.canAddNewSubPostAsOrganizer).toBe(expected);
		expect(tournament.canAddNewSubPost).toBe(forPlayers);
	});
});

describe("startedMatchByTeamId", () => {
	const fourTeamBracket = () =>
		Engine.create({
			type: "single_elimination",
			seeding: [1, 2, 3, 4],
			settings: null,
		});

	const withWinner = (
		data: ReturnType<typeof fourTeamBracket>,
		winnerTeamId: number,
	) => {
		const match = data.match.find(
			(candidate) =>
				candidate.opponent1?.id === winnerTeamId ||
				candidate.opponent2?.id === winnerTeamId,
		)!;
		const winnerSide =
			match.opponent1?.id === winnerTeamId ? "opponent1" : "opponent2";

		return Engine.reportResult(data, {
			matchId: match.id,
			scores: winnerSide === "opponent1" ? [2, 0] : [0, 2],
			winnerSide,
		}).data;
	};

	const singleElimination = (data: ReturnType<typeof fourTeamBracket>) =>
		testTournament({
			data,
			ctx: { settings: { bracketProgression: progressions.singleElimination } },
		});

	const teamIdsOf = (match: ReturnType<Tournament["startedMatchByTeamId"]>) => [
		match?.opponent1?.id,
		match?.opponent2?.id,
	];

	test("returns the match the team can play right now", () => {
		const tournament = singleElimination(fourTeamBracket());

		expect(teamIdsOf(tournament.startedMatchByTeamId(1))).toContain(1);
	});

	test("returns nothing while the winner waits for their next opponent", () => {
		const tournament = singleElimination(withWinner(fourTeamBracket(), 1));

		expect(tournament.startedMatchByTeamId(1)).toBeNull();
	});

	test("returns nothing for a team that was knocked out", () => {
		const data = fourTeamBracket();
		const firstMatchOfTeamOne = singleElimination(data).startedMatchByTeamId(1);
		const [loserTeamId] = teamIdsOf(firstMatchOfTeamOne).filter(
			(teamId) => teamId !== 1,
		);

		const tournament = singleElimination(withWinner(data, 1));

		expect(tournament.startedMatchByTeamId(loserTeamId!)).toBeNull();
	});

	test("returns the next match once both of its teams are known", () => {
		const tournament = singleElimination(
			withWinner(withWinner(fourTeamBracket(), 1), 2),
		);

		expect(teamIdsOf(tournament.startedMatchByTeamId(1))).toEqual(
			expect.arrayContaining([1, 2]),
		);
	});

	test("returns nothing for a team that is in no match", () => {
		const tournament = singleElimination(fourTeamBracket());

		expect(tournament.startedMatchByTeamId(99)).toBeNull();
	});

	test("ignores the preview of a bracket that has not started", () => {
		const tournament = testTournament({
			ctx: {
				teams: [1, 2, 3, 4].map((teamId) => tournamentCtxTeam(teamId)),
				settings: { bracketProgression: progressions.singleElimination },
			},
		});

		expect(tournament.brackets[0].preview).toBe(true);
		expect(tournament.startedMatchByTeamId(1)).toBeNull();
	});

	test("finds the match in a later bracket when the earlier one is over", () => {
		let groups = Engine.create({
			type: "round_robin",
			seeding: [1, 2],
			settings: { teamsPerGroup: 2 },
		});
		for (const match of groups.match) {
			groups = Engine.reportResult(groups, {
				matchId: match.id,
				scores: [2, 0],
				winnerSide: "opponent1",
			}).data;
		}
		const finals = Engine.create({
			type: "single_elimination",
			seeding: [1, 2],
			settings: null,
		});

		const tournament = testTournament({
			data: mergeStages(groups, finals),
			ctx: {
				settings: {
					bracketProgression: progressions.roundRobinToSingleElimination,
				},
			},
		});

		const match = tournament.startedMatchByTeamId(1);
		expect(match).not.toBeNull();
		expect(tournament.matchIdToBracketIdx(match!.id)).toBe(1);
	});
});
