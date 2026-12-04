import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import type { TournamentSettings } from "~/db/tables-json";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	createUnstartedTournament,
} from "../tests/fixtures";
import * as StreamQueueBoard from "./StreamQueueBoard";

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

	test("blocks Next match while the stream station is still playing the on-stream match", async () => {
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

		const board = StreamQueueBoard.build(await tournamentFromDB(tournamentId), {
			stations: {
				stations:
					await TournamentStationRepository.findAllByTournamentId(tournamentId),
				placements: [],
			},
		});

		expect(board.channels[0]).toMatchObject({
			hasNext: true,
			nextBlockedReason: "STATION_BUSY",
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
		expect(matchById.get(finalId)?.ratings?.seedQuality).toBe(4);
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
			seedQuality: 4,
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

const SWISS: TournamentSettings["bracketProgression"] = [
	{
		name: "Swiss",
		type: "swiss",
		requiresCheckIn: false,
		settings: { groupCount: 1, roundCount: 3 },
	},
];

const createUnstarted = (
	bracketProgression?: TournamentSettings["bracketProgression"],
) =>
	createUnstartedTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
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

	const ROUND_ROBIN: TournamentSettings["bracketProgression"] = [
		{
			name: "Groups",
			type: "round_robin",
			requiresCheckIn: false,
			settings: { teamsPerGroup: 4 },
		},
	];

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
		await queue(id, matchOf(a, d));

		const { upcoming } = await boardOf(id);
		const countByTeamId = new Map(
			upcoming.flatMap((match) =>
				match.teams.flatMap((team, idx) =>
					team ? [[team.id, match.queuedCounts[idx]] as const] : [],
				),
			),
		);

		expect(Object.fromEntries(countByTeamId)).toEqual({
			[b]: 0,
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
		const id = await createStartedWith(
			[
				{
					name: "Groups",
					type: "round_robin",
					requiresCheckIn: false,
					settings: { teamsPerGroup: 4 },
				},
			],
			2,
		);

		const rounds = await roundsOf(id);

		expect(rounds.map((round) => [round.name, round.matches.length])).toEqual([
			["Round 1", 4],
			["Round 2", 4],
			["Round 3", 4],
		]);
	});

	test("keeps the winners and losers rounds of a double elimination apart", async () => {
		const id = await createStartedWith(
			[
				{
					name: "Main",
					type: "double_elimination",
					requiresCheckIn: false,
					settings: {},
				},
			],
			4,
		);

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
		const id = await createStartedWith(
			[
				{
					name: "Groups",
					type: "round_robin",
					requiresCheckIn: false,
					settings: { teamsPerGroup: 4 },
				},
			],
			2,
		);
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
