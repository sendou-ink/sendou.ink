import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import * as Engine from "~/features/tournament-bracket/core/engine";
import type { BracketData } from "~/features/tournament-bracket/core/engine/types";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import {
	matchesOfRound,
	reportWinner,
	teamIds,
} from "~/features/tournament-bracket/core/tests/bracket-fixtures";
import { testTournament } from "~/features/tournament-bracket/core/tests/test-utils";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	createUnstartedTournament,
} from "../tests/fixtures";
import * as StreamQueueBoard from "./StreamQueueBoard";

const SWISS: TournamentSettings["bracketProgression"] = [
	{
		name: "Swiss",
		type: "swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 3 },
	},
];
const ROUND_ROBIN: TournamentSettings["bracketProgression"] = [
	{
		name: "Groups",
		type: "round_robin",
		requiresCheckIn: false,
		settings: { teamsPerGroup: 4 },
	},
];
const DOUBLE_ELIMINATION: TournamentSettings["bracketProgression"] = [
	{
		name: "Main",
		type: "double_elimination",
		requiresCheckIn: false,
		settings: {},
	},
];

const users = UserFactory.pool();

const createTournament = ({ isLan = false } = {}) =>
	createStartedTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		isLan,
	});

/** The board with its upcoming rounds flattened to their matches. */
const boardOf = async (tournamentId: number) => {
	const board = StreamQueueBoard.build(await tournamentFromDB(tournamentId));

	return {
		...board,
		upcoming: board.upcoming.flatMap((round) => round.matches),
	};
};

const queue = (tournamentId: number, matchId: number, isHeld = false) =>
	TournamentFactory.queueMatch({
		tournamentId,
		matchId,
		twitchAccount: CAST_ACCOUNT,
		isHeld,
	});

describe("StreamQueueBoard.build", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("names the LAN station playing a channel's queue", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			autoAssign: false,
			streamAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, firstId);
		const stations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);

		const board = StreamQueueBoard.build(await tournamentFromDB(tournamentId), {
			stations: {
				stations,
				placements:
					await TournamentStationRepository.findMatchPlacementsByTournamentId(
						tournamentId,
					),
			},
		});

		expect(board.channels).toMatchObject([
			{
				account: CAST_ACCOUNT,
				stationName: "Main stage",
				queue: [{ match: { id: firstId }, streamEta: { onStream: {} } }],
				nextBlockedReason: null,
			},
		]);
	});

	test("tells which entry the stream station is busy with: the on-stream match until it is over", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage"],
			autoAssign: false,
			streamAccount: CAST_ACCOUNT,
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, secondId);
		const stationEntryMatchId = async () => {
			const [channel] = StreamQueueBoard.build(
				await tournamentFromDB(tournamentId),
				{
					stations: {
						stations:
							await TournamentStationRepository.findAllByTournamentId(
								tournamentId,
							),
						placements: [],
					},
				},
			).channels;

			return [channel.onStream, ...channel.queue].find(
				(entry) => entry?.id === channel.stationEntryId,
			)?.match?.id;
		};

		expect(await stationEntryMatchId()).toBe(firstId);

		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });

		expect(await stationEntryMatchId()).toBe(secondId);
	});

	test("no entry is the station's on a channel without a stream station", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage"],
			autoAssign: false,
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});

		const board = StreamQueueBoard.build(await tournamentFromDB(tournamentId), {
			stations: {
				stations:
					await TournamentStationRepository.findAllByTournamentId(tournamentId),
				placements: [],
			},
		});

		expect(board.channels[0]).toMatchObject({
			stationName: null,
			stationEntryId: null,
		});
	});

	test("lists every unfinished match in play order, a match with a team still TBD included", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();

		const { upcoming } = await boardOf(tournamentId);

		expect(upcoming.map((match) => match.id)).toEqual([
			firstId,
			secondId,
			finalId,
		]);
	});

	test("leaves queued and finished matches out of the upcoming list", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();
		await queue(tournamentId, firstId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [secondId] });

		const { upcoming } = await boardOf(tournamentId);

		expect(upcoming.map((match) => match.id)).toEqual([finalId]);
	});

	test("pins the on-stream entry apart from the queue", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, secondId);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.onStream?.match?.id).toBe(firstId);
		expect(channel.queue.map((entry) => entry.match?.id)).toEqual([secondId]);
		expect(channel.hasNext).toBe(true);
		expect(channel.nextMatchId).toBe(secondId);
	});

	test("has no next match when only matches played off stream are queued", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createTournament();
		await queue(tournamentId, firstId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.queue).toMatchObject([{ status: "FLAGGED" }]);
		expect(channel.hasNext).toBe(false);
		expect(channel.nextMatchId).toBeNull();
	});

	test("estimates when matches become playable", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			finalId,
		} = await createTournament();

		const { upcoming } = await boardOf(tournamentId);
		const etaOf = (matchId: number) =>
			upcoming.find((match) => match.id === matchId)?.eta;

		expect(etaOf(firstId)?.latest).toBeLessThanOrEqual(Date.now());
		expect(etaOf(finalId)?.earliest).toBeGreaterThan(Date.now());
	});

	test("points out teams ready well before the stream is free", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, secondId);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.onStream?.streamEta).toBeNull();
		expect(channel.queue[0].streamEta?.onStream.earliest).toBeGreaterThan(
			Date.now(),
		);
		expect(channel.queue[0].streamEta?.gap).toMatchObject({
			kind: "TEAMS_WAITING",
		});
	});

	test("points out the stream free well before the teams are ready", async () => {
		const { tournamentId, finalId } = await createTournament();
		await queue(tournamentId, finalId, true);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.queue[0].streamEta?.gap).toMatchObject({
			kind: "STREAM_IDLE",
		});
	});

	test("never shows an entry as held in a LAN", async () => {
		const { tournamentId, finalId } = await createTournament({ isLan: true });
		await queue(tournamentId, finalId, true);

		const [channel] = (await boardOf(tournamentId)).channels;

		expect(channel.queue).toMatchObject([{ isHeld: false }]);
	});
});

describe("StreamQueueBoard.build, estimated teams and ratings", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	/** The board's matches by id, the tournament's teams in seed order given `ordinals` as their seeding skill. */
	const matchesOf = async (
		tournamentId: number,
		ordinals: Array<number | null> = [],
	) => {
		const tournament = await tournamentFromDB(tournamentId);
		for (const [idx, ordinal] of ordinals.entries()) {
			tournament.ctx.teams[idx].avgSeedingSkillOrdinal = ordinal;
		}
		const board = StreamQueueBoard.build(tournament);

		return {
			teamIds: tournament.ctx.teams.map((team) => team.id),
			channels: board.channels,
			matchById: new Map(
				board.upcoming
					.flatMap((round) => round.matches)
					.map((match) => [match.id, match]),
			),
		};
	};

	test("fills in the teams not known yet of an elimination match with the bracket's estimate", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			finalId,
		} = await createTournament();

		const {
			teamIds: [first, second, , fourth],
			matchById,
		} = await matchesOf(tournamentId);

		expect(matchById.get(firstId)?.teams).toEqual([
			expect.objectContaining({ id: first, isEstimate: false }),
			expect.objectContaining({ id: fourth, isEstimate: false }),
		]);
		expect(matchById.get(finalId)?.teams).toEqual([
			expect.objectContaining({ id: first, isEstimate: true }),
			expect.objectContaining({ id: second, isEstimate: true }),
		]);
	});

	test("estimates from the results so far, an upset winner taking the loser's place", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			finalId,
		} = await createTournament();
		await TournamentFactory.playMatches(tournamentId, {
			matchIds: [firstId],
			winner: "opponent2",
		});

		const {
			teamIds: [, second, , fourth],
			matchById,
		} = await matchesOf(tournamentId);

		expect(matchById.get(finalId)?.teams).toEqual([
			expect.objectContaining({ id: fourth, isEstimate: false }),
			expect.objectContaining({ id: second, isEstimate: true }),
		]);
	});

	test("rates seed quality from the teams' seeds, estimated ones included", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			finalId,
		} = await createTournament();

		const { matchById } = await matchesOf(tournamentId);

		expect(matchById.get(firstId)?.ratings?.seedQuality).toBe(2);
		expect(matchById.get(finalId)?.ratings?.seedQuality).toBe(5);
	});

	test("rates closeness from the teams' seeding skill, the favourite's winrate with it", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();

		const { matchById } = await matchesOf(tournamentId, [10, 3, 4, 0]);

		expect(matchById.get(firstId)?.ratings?.closeness).toMatchObject({
			rating: 1,
			favouriteIdx: 0,
		});
		expect(matchById.get(secondId)?.ratings?.closeness).toMatchObject({
			rating: 5,
			favouriteIdx: 1,
		});
		expect(
			matchById.get(finalId)?.ratings?.closeness?.favouriteWinrate,
		).toBeCloseTo(0.8, 2);
	});

	test("has no closeness when a team has no seeding skill", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
		} = await createTournament();

		const { matchById } = await matchesOf(tournamentId, [10, 3, 4, null]);

		expect(matchById.get(firstId)?.ratings).toMatchObject({
			closeness: null,
			seedQuality: 2,
		});
	});

	test("rates queued entries too", async () => {
		const { tournamentId, finalId } = await createTournament();
		await queue(tournamentId, finalId);

		const { channels } = await matchesOf(tournamentId, [10, 3, 4, 0]);

		expect(channels[0].queue[0].match?.ratings).toMatchObject({
			closeness: { rating: 2 },
			seedQuality: 5,
		});
	});

	test("leaves estimated teams out of the queued counts", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();
		await queue(tournamentId, finalId);

		const { matchById } = await matchesOf(tournamentId);

		expect(matchById.get(firstId)?.queuedCounts).toEqual([0, 0]);
		expect(matchById.get(secondId)?.queuedCounts).toEqual([0, 0]);
	});
});

/** `teamCount` (a divisor of 16) teams checked in to a tournament whose bracket hasn't started. */
const createUnstarted = (
	bracketProgression?: TournamentSettings["bracketProgression"],
	teamCount = 4,
) =>
	createUnstartedTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids(17).slice(1), 16 / teamCount),
		bracketProgression,
	});

/** Each upcoming pair's teams, lower id first. */
const upcomingPairs = (upcoming: StreamQueueBoard.StreamQueueUpcomingMatch[]) =>
	upcoming.flatMap((match) =>
		match.pair
			? [[match.pair.teamOneId, match.pair.teamTwoId].toSorted((a, b) => a - b)]
			: [],
	);

describe("StreamQueueBoard.build, matches not created yet", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("lists the matches of a bracket not started yet whose teams are known as pairs", async () => {
		const {
			id,
			teamIds: [first, second, third, fourth],
		} = await createUnstarted();

		const { upcoming } = await boardOf(id);

		expect(upcoming.every((match) => match.status === "NOT_STARTED")).toBe(
			true,
		);
		expect(upcomingPairs(upcoming)).toEqual([
			[first, fourth],
			[second, third],
		]);
	});

	test("points out no idle stream before the tournament has started", async () => {
		const {
			id,
			teamIds: [first, , , fourth],
		} = await createUnstarted();
		await TournamentFactory.queuePair({
			tournamentId: id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: first,
				teamTwoId: fourth,
			},
			twitchAccount: CAST_ACCOUNT,
		});

		const tournament = await tournamentFromDB(id);
		const startsAt = tournament.ctx.startsAt.getTime();
		const [channel] = StreamQueueBoard.build(tournament, {
			now: startsAt - 2 * 60 * 60 * 1000,
		}).channels;

		expect(channel.queue[0].streamEta).toMatchObject({ gap: null });
	});

	test("leaves a queued pair out of the upcoming list and shows it in its queue", async () => {
		const {
			id,
			teamIds: [first, second, third, fourth],
		} = await createUnstarted();
		await TournamentFactory.queuePair({
			tournamentId: id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: first,
				teamTwoId: fourth,
			},
			twitchAccount: CAST_ACCOUNT,
		});

		const { upcoming, channels } = await boardOf(id);

		expect(upcomingPairs(upcoming)).toEqual([[second, third]]);
		expect(channels[0].queue).toMatchObject([
			{
				status: "NOT_STARTED",
				match: { id: null, teams: [{ id: first }, { id: fourth }] },
			},
		]);
		expect(channels[0].hasNext).toBe(false);
	});

	test("flags a queued pair that no longer happens", async () => {
		const {
			id,
			teamIds: [first, second],
		} = await createUnstarted();
		await TournamentFactory.queuePair({
			tournamentId: id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: first,
				teamTwoId: second,
			},
			twitchAccount: CAST_ACCOUNT,
		});

		const [channel] = (await boardOf(id)).channels;

		expect(channel.queue).toMatchObject([
			{
				status: "FLAGGED",
				match: { id: null, teams: [{ id: first }, { id: second }] },
			},
		]);
	});

	test("flags a queued pair that lost a team and shows no match for it", async () => {
		const {
			id,
			teamIds: [first, , , fourth],
		} = await createUnstarted();
		await TournamentFactory.queuePair({
			tournamentId: id,
			pair: {
				bracketIdx: 0,
				roundNumber: 1,
				teamOneId: first,
				teamTwoId: fourth,
			},
			twitchAccount: CAST_ACCOUNT,
		});
		const tournament = await tournamentFromDB(id);
		// what deleting the team leaves of the entry
		tournament.ctx.streamQueue[0].teamOneId = null;

		const [channel] = StreamQueueBoard.build(tournament).channels;

		expect(channel.queue).toMatchObject([{ status: "FLAGGED", match: null }]);
		expect(channel.nextBlockedReason).toBe("FLAGGED");
	});

	test("keeps the rounds of a bracket not started yet in play order when a round's first matches are queued", async () => {
		const { id } = await createUnstarted(ROUND_ROBIN, 8);
		const groupARoundOne = (await boardOf(id)).upcoming.filter((match) =>
			match.name.startsWith("Groups A1."),
		);
		for (const match of groupARoundOne) {
			await TournamentFactory.queuePair({
				tournamentId: id,
				pair: match.pair!,
				twitchAccount: CAST_ACCOUNT,
			});
		}

		const rounds = StreamQueueBoard.build(await tournamentFromDB(id)).upcoming;

		expect(groupARoundOne).toHaveLength(2);
		expect(rounds.map((round) => [round.name, round.matches.length])).toEqual([
			["Round 1", 2],
			["Round 2", 4],
			["Round 3", 4],
		]);
	});

	test("lists the matches of a round of a bracket not started yet a group at a time", async () => {
		const { id } = await createUnstarted(ROUND_ROBIN, 8);

		const [roundOne] = StreamQueueBoard.build(
			await tournamentFromDB(id),
		).upcoming;

		expect(roundOne.matches.map((match) => match.name)).toEqual([
			"Groups A1.1",
			"Groups A1.2",
			"Groups B1.1",
			"Groups B1.2",
		]);
	});

	test("lists the next swiss round only once every match of the current round is over", async () => {
		const { id } = await createUnstarted(SWISS);
		const [firstMatch, secondMatch] = await TournamentFactory.startBracket(id);

		await TournamentFactory.playMatches(id, { matchIds: [firstMatch.id] });
		expect(upcomingPairs((await boardOf(id)).upcoming)).toEqual([]);

		await TournamentFactory.playMatches(id, { matchIds: [secondMatch.id] });
		const { upcoming } = await boardOf(id);

		expect(upcomingPairs(upcoming)).toHaveLength(2);
		expect(upcoming.every((match) => match.name.startsWith("Swiss 2."))).toBe(
			true,
		);
	});
});

describe("StreamQueueBoard.build, queued counts", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("counts per team its matches waiting in the queues, on stream and flagged ones left out", async () => {
		const { id } = await createUnstarted(ROUND_ROBIN);
		await TournamentFactory.startBracket(id);
		const bracket = (await tournamentFromDB(id)).brackets[0];
		const firstRoundId = Math.min(
			...bracket.data.round.map((round) => round.id),
		);
		const [onStream, playedOffStream] = bracket.data.match.filter(
			(match) => match.roundId === firstRoundId,
		);
		const teamsOf = (match: (typeof bracket.data.match)[number]) => [
			match.opponent1!.id!,
			match.opponent2!.id!,
		];
		const [a, b] = teamsOf(onStream);
		const [c, d] = teamsOf(playedOffStream);
		const matchOf = (one: number, two: number) =>
			bracket.data.match.find((match) =>
				[one, two].every((teamId) => teamsOf(match).includes(teamId)),
			)!.id;

		await TournamentFactory.castMatch({
			tournamentId: id,
			matchId: onStream.id,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(id, playedOffStream.id);
		await TournamentFactory.playMatches(id, {
			matchIds: [playedOffStream.id],
		});
		await queue(id, matchOf(a, c));
		await queue(id, matchOf(b, d));

		const { upcoming } = await boardOf(id);
		const countByTeamId = new Map(
			upcoming.flatMap((match) =>
				match.teams.flatMap((team, idx) =>
					team ? [[team.id, match.queuedCounts[idx]] as const] : [],
				),
			),
		);

		expect(Object.fromEntries(countByTeamId)).toEqual({
			[a]: 1,
			[b]: 1,
			[c]: 1,
			[d]: 1,
		});
	});
});

describe("StreamQueueBoard.build, upcoming rounds", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const createStartedWith = async (
		bracketProgression: TournamentSettings["bracketProgression"],
		rosterSize: number,
	) => {
		const { id } = await createUnstartedTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), rosterSize),
			bracketProgression,
		});
		await TournamentFactory.startBracket(id);

		return id;
	};

	const roundsOf = async (tournamentId: number) =>
		StreamQueueBoard.build(await tournamentFromDB(tournamentId)).upcoming;

	test("groups a round robin round across the bracket's groups", async () => {
		const id = await createStartedWith(ROUND_ROBIN, 2);

		const rounds = await roundsOf(id);

		expect(rounds.map((round) => [round.name, round.matches.length])).toEqual([
			["Round 1", 4],
			["Round 2", 4],
			["Round 3", 4],
		]);
	});

	test("keeps the winners and losers rounds of a double elimination apart", async () => {
		const id = await createStartedWith(DOUBLE_ELIMINATION, 4);

		const rounds = await roundsOf(id);

		expect(rounds.map((round) => round.name)).toEqual([
			"WB Semis",
			"WB Finals",
			"LB Semis",
			"LB Finals",
			"Grand Finals",
			"Bracket Reset",
		]);
	});

	test("counts the matches of a round already queued or on stream", async () => {
		const id = await createStartedWith(ROUND_ROBIN, 2);
		const [first, second] = (await roundsOf(id))[0].matches;
		await TournamentFactory.castMatch({
			tournamentId: id,
			matchId: first.id!,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(id, second.id!);

		const rounds = await roundsOf(id);

		expect(
			rounds.map((round) => [round.matches.length, round.pickedMatchCount]),
		).toEqual([
			[2, 2],
			[4, 0],
			[4, 0],
		]);
	});
});

describe("StreamQueueBoard.build, picked match counts", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("leaves the flagged entries of a round out of its picked match count", async () => {
		const { id } = await createUnstarted(ROUND_ROBIN, 8);
		await TournamentFactory.startBracket(id);
		const [onStream, queued, playedOffStream] = (await boardOf(id)).upcoming;
		await TournamentFactory.castMatch({
			tournamentId: id,
			matchId: onStream.id!,
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(id, queued.id!);
		await queue(id, playedOffStream.id!);
		await TournamentFactory.playMatches(id, {
			matchIds: [playedOffStream.id!],
		});

		const [roundOne] = StreamQueueBoard.build(
			await tournamentFromDB(id),
		).upcoming;

		expect(roundOne).toMatchObject({ name: "Round 1", pickedMatchCount: 2 });
		expect(roundOne.matches).toHaveLength(1);
	});

	test("counts the queued pairs of a round, ones that no longer happen left out", async () => {
		const { id } = await createUnstarted(ROUND_ROBIN, 8);
		const [first, second] = (await boardOf(id)).upcoming;
		for (const pair of [
			first.pair!,
			{ ...first.pair!, teamTwoId: second.pair!.teamTwoId },
		]) {
			await TournamentFactory.queuePair({
				tournamentId: id,
				pair,
				twitchAccount: CAST_ACCOUNT,
			});
		}

		const board = StreamQueueBoard.build(await tournamentFromDB(id));

		expect(board.channels[0].queue).toMatchObject([
			{ status: "NOT_STARTED" },
			{ status: "FLAGGED" },
		]);
		expect(board.upcoming[0]).toMatchObject({
			name: "Round 1",
			pickedMatchCount: 1,
		});
		expect(board.upcoming[0].matches).toHaveLength(3);
	});
});

describe("StreamQueueBoard.build, bracket reset", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	/** A started double elimination of four teams and the ids of its grand finals and bracket reset. */
	const createStartedDoubleElimination = async () => {
		const { id } = await createUnstarted(DOUBLE_ELIMINATION);
		await TournamentFactory.startBracket(id);
		const { data } = (await tournamentFromDB(id)).brackets[0];

		return {
			id,
			grandFinalsId: matchesOfRound(data, "finals", 1)[0].id,
			bracketResetId: matchesOfRound(data, "finals", 2)[0].id,
		};
	};

	/** Plays every match up to the grand finals, then the grand finals with the given side (1: the winners bracket team) winning. */
	const playToGrandFinals = async (
		tournament: Awaited<ReturnType<typeof createStartedDoubleElimination>>,
		grandFinalsWinner?: "opponent1" | "opponent2",
	) => {
		const { data } = (await tournamentFromDB(tournament.id)).brackets[0];
		const matchIds = data.match
			.map((match) => match.id)
			.filter(
				(matchId) =>
					matchId !== tournament.grandFinalsId &&
					matchId !== tournament.bracketResetId,
			);

		let played = await TournamentFactory.playMatches(tournament.id, {
			matchIds,
		});
		while (played.length > 0) {
			played = await TournamentFactory.playMatches(tournament.id, { matchIds });
		}
		if (grandFinalsWinner) {
			await TournamentFactory.playMatches(tournament.id, {
				matchIds: [tournament.grandFinalsId],
				winner: grandFinalsWinner,
			});
		}
	};

	test("lists the bracket reset while the grand finals are undecided", async () => {
		const tournament = await createStartedDoubleElimination();
		await playToGrandFinals(tournament);

		const { upcoming } = await boardOf(tournament.id);

		expect(upcoming.map((match) => match.id)).toEqual([
			tournament.grandFinalsId,
			tournament.bracketResetId,
		]);
	});

	test("lists no bracket reset once the winners bracket team won the grand finals", async () => {
		const tournament = await createStartedDoubleElimination();
		await playToGrandFinals(tournament, "opponent1");

		expect((await boardOf(tournament.id)).upcoming).toEqual([]);
	});

	test("lists the bracket reset as playable once the losers bracket team won the grand finals", async () => {
		const tournament = await createStartedDoubleElimination();
		await playToGrandFinals(tournament, "opponent2");

		expect((await boardOf(tournament.id)).upcoming).toMatchObject([
			{ id: tournament.bracketResetId, status: "STARTED" },
		]);
	});

	test.each([
		{
			why: "waits for its teams while the grand finals are undecided",
			grandFinalsWinner: undefined,
			status: "WAITING_FOR_TEAMS",
			isNext: true,
		},
		{
			why: "is flagged once the winners bracket team won the grand finals",
			grandFinalsWinner: "opponent1",
			status: "FLAGGED",
			isNext: false,
		},
		{
			why: "is held once the losers bracket team won the grand finals",
			grandFinalsWinner: "opponent2",
			status: "HELD",
			isNext: true,
		},
	] as const)(
		"a queued bracket reset $why",
		async ({ grandFinalsWinner, status, isNext }) => {
			const tournament = await createStartedDoubleElimination();
			await queue(tournament.id, tournament.bracketResetId, true);
			await playToGrandFinals(tournament, grandFinalsWinner);

			const loaded = await tournamentFromDB(tournament.id);
			const [channel] = StreamQueueBoard.build(loaded).channels;

			expect(channel.queue).toMatchObject([{ status }]);
			expect(channel).toMatchObject({
				hasNext: isNext,
				nextMatchId: isNext ? tournament.bracketResetId : null,
				nextBlockedReason: isNext ? null : "FLAGGED",
			});
			expect(loaded.matchWillNotBePlayed(tournament.bracketResetId)).toBe(
				status === "FLAGGED",
			);
			expect(loaded.matchWillNotBePlayed(tournament.grandFinalsId)).toBe(false);
		},
	);
});

describe("StreamQueueBoard.build, rounds of swiss groups on different rounds", () => {
	const TWO_GROUP_SWISS: TournamentSettings["bracketProgression"] = [
		{
			name: "Swiss",
			type: "swiss",
			requiresCheckIn: false,
			settings: { groupCount: 2, roundCount: 3 },
		},
	];
	const swissTournament = (data: BracketData) =>
		testTournament({
			data,
			ctx: { settings: { bracketProgression: TWO_GROUP_SWISS } },
		});
	const withRoundPlayed = (
		data: BracketData,
		groupId: number,
		roundNumber: number,
	) => {
		const round = data.round.find(
			(candidate) =>
				candidate.groupId === groupId && candidate.number === roundNumber,
		);

		return data.match
			.filter((match) => match.roundId === round?.id)
			.reduce(
				(played, match) => reportWinner(played, match.id, "opponent1"),
				data,
			);
	};
	/** The group's next round generated like the organizer's advance does. */
	const withNextRound = (data: BracketData, groupId: number): BracketData => {
		const bracket = swissTournament(data).brackets[0];
		const round = Engine.generateRound(data, {
			groupId,
			standings: bracket.standings,
			settings: bracket.settings,
		});
		if (!round.ok) throw new Error(round.error);
		const nextMatchId = Math.max(...data.match.map((match) => match.id)) + 1;

		return {
			...data,
			match: [
				...data.match,
				...round.value.matches.map((match, idx) => ({
					...match,
					id: nextMatchId + idx,
					stageId: data.stage[0].id,
					groupId: round.value.groupId,
					roundId: round.value.roundId,
					winnerSide: null,
				})),
			],
		};
	};

	test("lists the next round of a group behind before the round a group ahead is on", () => {
		const created = Engine.create({
			type: "swiss",
			seeding: teamIds(8),
			settings: TWO_GROUP_SWISS[0].settings,
		});
		const [groupAhead, groupBehind] = created.group.map((group) => group.id);
		let data = withRoundPlayed(created, groupAhead, 1);
		data = withRoundPlayed(withNextRound(data, groupAhead), groupAhead, 2);
		data = withRoundPlayed(withNextRound(data, groupAhead), groupBehind, 1);

		const { upcoming } = StreamQueueBoard.build(swissTournament(data));

		expect(
			upcoming.map((round) => [
				round.name,
				round.matches.map((match) => match.status),
			]),
		).toEqual([
			["Round 2", ["NOT_STARTED", "NOT_STARTED"]],
			["Round 3", ["STARTED", "STARTED"]],
		]);
	});
});

describe("StreamQueueBoard.streamEtaOf", () => {
	const NOW = Date.UTC(2026, 11, 5, 12);
	/** An estimate from `earliestMinutes` to `latestMinutes` from now. */
	const range = (earliestMinutes: number, latestMinutes = earliestMinutes) => ({
		earliest: NOW + earliestMinutes * 60_000,
		latest: NOW + latestMinutes * 60_000,
	});

	test.each([
		{
			why: "teams ready and stream free at the same time",
			teamsReady: range(30),
			streamFree: range(30),
			gap: null,
		},
		{
			why: "teams waiting under 10 minutes",
			teamsReady: range(20.1),
			streamFree: range(30),
			gap: null,
		},
		{
			why: "teams waiting exactly 10 minutes",
			teamsReady: range(20),
			streamFree: range(30),
			gap: { kind: "TEAMS_WAITING", minutes: 10 },
		},
		{
			why: "teams waiting 12 minutes, rounded down",
			teamsReady: range(18),
			streamFree: range(30),
			gap: { kind: "TEAMS_WAITING", minutes: 10 },
		},
		{
			why: "teams waiting 13 minutes, rounded up",
			teamsReady: range(17),
			streamFree: range(30),
			gap: { kind: "TEAMS_WAITING", minutes: 15 },
		},
		{
			why: "teams waiting an hour",
			teamsReady: range(0),
			streamFree: range(60),
			gap: { kind: "TEAMS_WAITING", minutes: 60 },
		},
		{
			why: "stream idle under 10 minutes",
			teamsReady: range(30),
			streamFree: range(20.1),
			gap: null,
		},
		{
			why: "stream idle exactly 10 minutes",
			teamsReady: range(30),
			streamFree: range(20),
			gap: { kind: "STREAM_IDLE", minutes: 10 },
		},
		{
			why: "stream idle 23 minutes, rounded up",
			teamsReady: range(30),
			streamFree: range(7),
			gap: { kind: "STREAM_IDLE", minutes: 25 },
		},
		{
			why: "the middles of the estimates 20 minutes apart",
			teamsReady: range(0, 20),
			streamFree: range(10, 50),
			gap: { kind: "TEAMS_WAITING", minutes: 20 },
		},
		{
			why: "estimates overlapping with middles under 10 minutes apart",
			teamsReady: range(0, 40),
			streamFree: range(20, 30),
			gap: null,
		},
	] as const)("$why", ({ teamsReady, streamFree, gap }) => {
		const onStream =
			teamsReady.earliest + teamsReady.latest >
			streamFree.earliest + streamFree.latest
				? teamsReady
				: streamFree;

		expect(
			StreamQueueBoard.streamEtaOf({ teamsReady, streamFree, onStream }),
		).toEqual({ onStream, gap });
	});
});

describe("StreamQueueBoard.nextMatchBlockedReason", () => {
	const entry = (status: StreamQueueBoard.StreamQueueBoardEntry["status"]) => ({
		id: 1,
		status,
		isHeld: false,
		match: null,
		streamEta: null,
	});

	test.each([
		{ why: "nothing queued", channelQueue: [], expected: "EMPTY" },
		{
			why: "only matches not created yet",
			channelQueue: [entry("NOT_STARTED")],
			expected: "NOT_STARTED",
		},
		{
			why: "only flagged entries",
			channelQueue: [entry("FLAGGED")],
			expected: "FLAGGED",
		},
		{
			why: "flagged entries and matches not created yet",
			channelQueue: [entry("FLAGGED"), entry("NOT_STARTED")],
			expected: "NOT_STARTED",
		},
	])("$why: $expected", ({ channelQueue, expected }) => {
		expect(
			StreamQueueBoard.nextMatchBlockedReason({
				hasNext: false,
				queue: channelQueue,
			}),
		).toBe(expected);
	});

	test("none with a next entry", () => {
		expect(
			StreamQueueBoard.nextMatchBlockedReason({
				hasNext: true,
				queue: [entry("PLAYABLE")],
			}),
		).toBeNull();
	});
});
