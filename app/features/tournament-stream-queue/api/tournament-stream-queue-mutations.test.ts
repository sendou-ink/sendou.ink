import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentStaffFactory from "~/db/seed/factories/TournamentStaffFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	clearTournamentDataCache,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchVodRepository from "~/features/tournament-bracket/TournamentMatchVodRepository.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	createUnstartedTournament,
	OTHER_CAST_ACCOUNT,
} from "../tests/fixtures";
import * as mutations from "./tournament-stream-queue-mutations";

const locationOf = (answer: unknown) =>
	answer instanceof Response ? answer.headers.get("Location") : null;

const users = UserFactory.pool();
const organizerId = () => users.id(1);
const otherUserId = () => users.id(18);

const channel = { platform: "TWITCH" as const, account: CAST_ACCOUNT };
const otherChannel = {
	platform: "TWITCH" as const,
	account: OTHER_CAST_ACCOUNT,
};

const createTournament = async ({ isLan = false } = {}) => {
	const tournament = await createStartedTournament({
		authorId: organizerId(),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
		isLan,
	});

	return { ...tournament, params: { id: String(tournament.tournamentId) } };
};

const queueOf = async (tournamentId: number) =>
	(await tournamentFromDB(tournamentId)).ctx.streamQueue;

const castHistoryMatchIds = async (tournamentId: number) =>
	(
		await TournamentMatchVodRepository.findCastedMatchHistoryByTournamentId(
			tournamentId,
		)
	).map((entry) => entry.matchId);

const add = (
	params: { id: string },
	matchId: number,
	addedChannel: { platform: "TWITCH"; account: string } = channel,
	user = organizerId(),
) =>
	callMutationAnswer(
		() =>
			mutations.addToQueue({
				tournamentId: Number(params.id),
				matchId,
				channel: addedChannel,
			}),
		{ user },
	);

const nextMatch = (params: { id: string }, matchId: number) =>
	callMutationAnswer(
		() =>
			mutations.nextMatch({
				tournamentId: Number(params.id),
				channel,
				matchId,
			}),
		{ user: organizerId() },
	);

describe("Stream queue action ADD_TO_QUEUE", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("rejects a bracket reset that won't be played", async () => {
		const tournament = await createUnstartedTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			bracketProgression: [
				{
					name: "Main",
					type: "double_elimination",
					requiresCheckIn: false,
					settings: {},
				},
			],
		});
		await TournamentFactory.startBracket(tournament.id);
		let played = await TournamentFactory.playMatches(tournament.id);
		while (played.length > 0) {
			played = await TournamentFactory.playMatches(tournament.id);
		}
		const { data } = (await tournamentFromDB(tournament.id)).brackets[0];
		const bracketResetRound = data.round.find(
			(round) => round.section === "finals" && round.number === 2,
		);
		const bracketReset = data.match.find(
			(match) => match.roundId === bracketResetRound?.id,
		)!;

		const response = await add({ id: String(tournament.id) }, bracketReset.id);

		assertResponseErrored(response, "The match won't be played");
		expect(await queueOf(tournament.id)).toEqual([]);
	});

	test("stores the channel as the tournament has it, whatever the casing sent", async () => {
		const { tournamentId, finalId, params } = await createTournament();

		await add(params, finalId, {
			platform: "TWITCH",
			account: CAST_ACCOUNT.toUpperCase(),
		});

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, account: CAST_ACCOUNT },
		]);
	});

	test("holds a match queued before it is playable", async () => {
		const { tournamentId, finalId, params } = await createTournament();

		await add(params, finalId);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isHeld: true, status: "WAITING_FOR_TEAMS" },
		]);
	});

	test("doesn't hold a match queued while playable", async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
			params,
		} = await createTournament();

		await add(params, semifinalId);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: semifinalId, isHeld: false, status: "PLAYABLE" },
		]);
	});

	test("never holds in a LAN", async () => {
		const { tournamentId, finalId, params } = await createTournament({
			isLan: true,
		});

		await add(params, finalId);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isHeld: false },
		]);
	});

	test("stores the pair of a match whose teams are known", async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
			params,
		} = await createTournament();
		await add(params, semifinalId);

		const [entry] = await queueOf(tournamentId);
		expect(entry).toMatchObject({ bracketIdx: 0, status: "PLAYABLE" });
		expect(entry.teamOneId).not.toBeNull();
		expect(entry.teamTwoId).not.toBeNull();
	});

	test("rejects a match already in another channel's queue", async () => {
		const { finalId, params } = await createTournament();
		await add(params, finalId);

		const response = await add(params, finalId, otherChannel);

		assertResponseErrored(response, "already in a stream queue");
	});

	test("rejects users who are neither organizers nor streamers", async () => {
		const { finalId, params } = await createTournament();

		const response = await add(params, finalId, channel, otherUserId());

		assertResponseErrored(response, "Not an organizer or streamer");
	});

	test("lets a streamer queue", async () => {
		const { tournamentId, finalId, params } = await createTournament();
		await TournamentStaffFactory.create({
			tournamentId,
			userId: otherUserId(),
			role: "STREAMER",
		});
		clearTournamentDataCache(tournamentId);

		await add(params, finalId, channel, otherUserId());

		expect(await queueOf(tournamentId)).toHaveLength(1);
	});
});

describe("Stream queue action ADD_PAIR_TO_QUEUE", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	const createUnstarted = async () => {
		const tournament = await createUnstartedTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
		});

		return { ...tournament, params: { id: String(tournament.id) } };
	};

	const addPair = (
		params: { id: string },
		teamOneId: number,
		teamTwoId: number,
		addedChannel: { platform: "TWITCH"; account: string } = channel,
	) =>
		callMutationAnswer(
			() =>
				mutations.addPairToQueue({
					tournamentId: Number(params.id),
					bracketIdx: 0,
					roundNumber: 1,
					teamOneId,
					teamTwoId,
					channel: addedChannel,
				}),
			{ user: organizerId() },
		);

	test("queues a match of a bracket not started yet by its pair, not held until it is created", async () => {
		const {
			id,
			teamIds: [first, , , fourth],
			params,
		} = await createUnstarted();

		await addPair(params, first, fourth);

		expect(await queueOf(id)).toMatchObject([
			{
				matchId: null,
				bracketIdx: 0,
				teamOneId: first,
				teamTwoId: fourth,
				isHeld: false,
				status: "NOT_STARTED",
			},
		]);
	});

	test("rejects a pair that doesn't play each other", async () => {
		const {
			teamIds: [first, second],
			params,
		} = await createUnstarted();

		const response = await addPair(params, first, second);

		assertResponseErrored(response, "can't be queued");
	});

	test("rejects a pair already in another channel's queue, in either order", async () => {
		const {
			teamIds: [first, , , fourth],
			params,
		} = await createUnstarted();
		await addPair(params, first, fourth);

		const response = await addPair(params, fourth, first, otherChannel);

		assertResponseErrored(response, "already in a stream queue");
	});
});

describe("Stream queue actions moving the on-stream match", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("Next match puts the first queued match on stream, releases it and records it in the cast history", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
			params,
		} = await createTournament();
		await add(params, firstId);
		await add(params, secondId);
		await add(params, finalId);

		await nextMatch(params, firstId);
		await nextMatch(params, secondId);

		const tournament = await tournamentFromDB(tournamentId);
		expect(tournament.ctx.streamQueue).toMatchObject([
			{ matchId: secondId, isOnStream: true, isHeld: false },
			{ matchId: finalId, isOnStream: false },
		]);
		expect(tournament.castChannelOfMatch(secondId)).toMatchObject(channel);
		expect(await castHistoryMatchIds(tournamentId)).toEqual([
			firstId,
			secondId,
		]);
	});

	test("Next match errors while the next match waits for its teams, which stays queued and held", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			finalId,
			params,
		} = await createTournament();
		await add(params, finalId);
		await add(params, firstId);

		const response = await nextMatch(params, finalId);

		assertResponseErrored(response, "still waiting for its teams");
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isOnStream: false, isHeld: true },
			{ matchId: firstId, isOnStream: false },
		]);
		expect(await castHistoryMatchIds(tournamentId)).toEqual([]);
	});

	test("Next match pressed again for the match gone on stream changes nothing", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await add(params, secondId);
		await nextMatch(params, firstId);

		const response = await nextMatch(params, firstId);

		expect(locationOf(response)).toBeNull();
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: true },
			{ matchId: secondId, isOnStream: false },
		]);
	});

	test("Next match errors when another match is next than the one pressed for", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await add(params, secondId);

		const response = await nextMatch(params, secondId);

		assertResponseErrored(response, "The stream queue changed");
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: false },
			{ matchId: secondId, isOnStream: false },
		]);
	});

	test("Next match skips the matches played off stream, which stay flagged", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await add(params, secondId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });

		await nextMatch(params, secondId);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: false, status: "FLAGGED" },
			{ matchId: secondId, isOnStream: true },
		]);
	});

	test("Next match errors with nothing queued after the on-stream match, which stays on stream", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await nextMatch(params, firstId);

		const response = await nextMatch(params, secondId);

		assertResponseErrored(response, "Nothing queued to put on stream");
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: true },
		]);
	});

	test("Put on stream puts the given entry on stream ahead of the queue, replacing the on-stream entry", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
			params,
		} = await createTournament();
		for (const matchId of [firstId, finalId, secondId]) {
			await add(params, matchId);
		}
		await nextMatch(params, firstId);
		const second = (await queueOf(tournamentId)).find(
			(entry) => entry.matchId === secondId,
		)!;

		await callMutationAnswer(
			() =>
				mutations.putOnStream({
					tournamentId: Number(params.id),
					entryId: second.id,
				}),
			{ user: organizerId() },
		);

		const [onStream, queued] = R.partition(
			await queueOf(tournamentId),
			(entry) => entry.isOnStream,
		);
		expect(onStream).toMatchObject([{ matchId: secondId }]);
		expect(queued).toMatchObject([{ matchId: finalId }]);
		expect(await castHistoryMatchIds(tournamentId)).toEqual([
			firstId,
			secondId,
		]);
	});

	test("Put on stream releases a held match", async () => {
		const { tournamentId, semifinalIds, finalId, params } =
			await createTournament();
		await add(params, finalId);
		await TournamentFactory.playMatches(tournamentId, {
			matchIds: [...semifinalIds],
		});
		clearTournamentDataCache(tournamentId);
		const [held] = await queueOf(tournamentId);
		expect(held).toMatchObject({ isHeld: true, status: "HELD" });

		await callMutationAnswer(
			() =>
				mutations.putOnStream({
					tournamentId: Number(params.id),
					entryId: held.id,
				}),
			{ user: organizerId() },
		);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isOnStream: true, isHeld: false },
		]);
	});

	test("Put on stream refuses a match still waiting for its teams", async () => {
		const { tournamentId, finalId, params } = await createTournament();
		await add(params, finalId);
		const [entry] = await queueOf(tournamentId);

		const response = await callMutationAnswer(
			() =>
				mutations.putOnStream({
					tournamentId: Number(params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(
			response,
			"The match is still waiting for its teams: it can go on stream once they can play it",
		);
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isOnStream: false, isHeld: true },
		]);
	});

	test("Put on stream refuses a match played off stream", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [firstId] });
		const [entry] = await queueOf(tournamentId);

		const response = await callMutationAnswer(
			() =>
				mutations.putOnStream({
					tournamentId: Number(params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(response, "The match can't be put on stream");
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: false },
		]);
	});

	test("Put on stream on the match on stream already changes nothing", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await add(params, secondId);
		await nextMatch(params, firstId);
		const [onStream] = await queueOf(tournamentId);

		const response = await callMutationAnswer(
			() =>
				mutations.putOnStream({
					tournamentId: Number(params.id),
					entryId: onStream.id,
				}),
			{ user: organizerId() },
		);

		expect(locationOf(response)).toBeNull();
		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: firstId, isOnStream: true },
			{ matchId: secondId, isOnStream: false },
		]);
	});

	test("taking the on-stream match off stream leaves the channel with none", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId],
			params,
		} = await createTournament();
		await add(params, firstId);
		await nextMatch(params, firstId);
		const [onStream] = await queueOf(tournamentId);

		await callMutationAnswer(
			() =>
				mutations.removeFromQueue({
					tournamentId: Number(params.id),
					entryId: onStream.id,
				}),
			{ user: organizerId() },
		);

		expect(await queueOf(tournamentId)).toEqual([]);
	});
});

describe("Stream queue actions on an entry", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	test("moves an entry down the queue", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
			params,
		} = await createTournament();
		for (const matchId of [firstId, secondId, finalId]) {
			await add(params, matchId);
		}
		const [first] = await queueOf(tournamentId);

		await callMutationAnswer(
			() =>
				mutations.moveInQueue({
					tournamentId: Number(params.id),
					entryId: first.id,
					direction: "DOWN",
				}),
			{ user: organizerId() },
		);

		expect((await queueOf(tournamentId)).map((entry) => entry.matchId)).toEqual(
			[secondId, firstId, finalId],
		);
	});

	test("Let them play releases a held entry, keeping it in the queue", async () => {
		const { tournamentId, finalId, params } = await createTournament();
		await add(params, finalId);
		const [entry] = await queueOf(tournamentId);

		await callMutationAnswer(
			() =>
				mutations.release({
					tournamentId: Number(params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		expect(await queueOf(tournamentId)).toMatchObject([
			{ matchId: finalId, isHeld: false },
		]);
	});

	test("removing an entry of another tournament errors", async () => {
		const first = await createTournament();
		await add(first.params, first.finalId);
		const [entry] = await queueOf(first.tournamentId);
		const second = await createTournament();

		const response = await callMutationAnswer(
			() =>
				mutations.removeFromQueue({
					tournamentId: Number(second.params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(response, "Not in the stream queue");
		expect(await queueOf(first.tournamentId)).toHaveLength(1);
	});
});

describe("Stream queue actions with a LAN stream station", () => {
	beforeEach(async () => {
		await users.create(18);
	});

	const placementsOf = (tournamentId: number) =>
		TournamentStationRepository.findMatchPlacementsByTournamentId(tournamentId);

	/** "Main stage" is the stream station of the cast channel, "Station 2" a regular one, auto-assigning. */
	const createStreamTournament = async () => {
		const tournament = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			streamAccount: CAST_ACCOUNT,
		});

		return { ...tournament, params: { id: String(tournament.tournamentId) } };
	};

	test("queueing a match on the channel moves it to the stream station, freeing its station for auto-assignment", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
		} = await createStreamTournament();
		await autoAssignStations(await tournamentFromDB(tournamentId));
		expect(await placementsOf(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 1 },
		]);

		await add(params, first);

		expect(await placementsOf(tournamentId)).toEqual([
			{ matchId: second, stationId, isAutoAssigned: 1 },
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	const onStreamMatchId = async (tournamentId: number) =>
		(await queueOf(tournamentId)).find((entry) => entry.isOnStream)?.matchId;

	test("a queued match that can be played goes on stream by itself, the station playing it", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first, second],
		} = await createStreamTournament();

		await add(params, first);
		await add(params, second);

		expect(await onStreamMatchId(tournamentId)).toBe(first);
		expect(await castHistoryMatchIds(tournamentId)).toEqual([first]);
	});

	test("the next match that can be played goes on stream once the on-stream match is over", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first, second],
			finalId,
		} = await createStreamTournament();
		await add(params, first);
		await add(params, finalId);
		await add(params, second);

		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });
		clearTournamentDataCache(tournamentId);
		await autoAssignStations(await tournamentFromDB(tournamentId));

		expect(await onStreamMatchId(tournamentId)).toBe(second);
		expect((await queueOf(tournamentId)).map((entry) => entry.matchId)).toEqual(
			[finalId, second],
		);
		expect(await castHistoryMatchIds(tournamentId)).toEqual([first, second]);
	});

	test("refuses Next match and Put on stream, the station puts its matches on stream", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first, second],
		} = await createStreamTournament();
		await add(params, first);
		await add(params, second);
		const queued = (await queueOf(tournamentId)).find(
			(entry) => entry.matchId === second,
		)!;

		assertResponseErrored(
			await nextMatch(params, second),
			"go on stream by themselves",
		);
		assertResponseErrored(
			await callMutationAnswer(
				() =>
					mutations.putOnStream({
						tournamentId: Number(params.id),
						entryId: queued.id,
					}),
				{ user: organizerId() },
			),
			"go on stream by themselves",
		);
		expect(await onStreamMatchId(tournamentId)).toBe(first);
	});

	test("refuses removing the match the stream station is playing", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first],
		} = await createStreamTournament();
		await add(params, first);
		const [entry] = await queueOf(tournamentId);

		const res = await callMutationAnswer(
			() =>
				mutations.removeFromQueue({
					tournamentId: Number(params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		assertResponseErrored(res, "being played on the stream station");
		expect(await onStreamMatchId(tournamentId)).toBe(first);
	});

	test("the on-stream match can be taken off stream once it is over", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first],
		} = await createStreamTournament();
		await add(params, first);
		const [entry] = await queueOf(tournamentId);
		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });
		clearTournamentDataCache(tournamentId);

		await callMutationAnswer(
			() =>
				mutations.removeFromQueue({
					tournamentId: Number(params.id),
					entryId: entry.id,
				}),
			{ user: organizerId() },
		);

		expect(await queueOf(tournamentId)).toEqual([]);
	});

	test("a later match removed from the channel's queue leaves the stream station", async () => {
		const {
			tournamentId,
			params,
			stationIds: [streamStationId],
			semifinalIds: [first, second],
		} = await createStreamTournament();
		await add(params, first);
		await add(params, second);
		const queued = (await queueOf(tournamentId)).find(
			(entry) => entry.matchId === second,
		)!;

		await callMutationAnswer(
			() =>
				mutations.removeFromQueue({
					tournamentId: Number(params.id),
					entryId: queued.id,
				}),
			{ user: organizerId() },
		);

		expect(
			(await placementsOf(tournamentId)).filter(
				(placement) => placement.stationId === streamStationId,
			),
		).toEqual([
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("the match the stream station is playing keeps its place while it isn't on stream yet", async () => {
		const {
			tournamentId,
			params,
			semifinalIds: [first, second],
		} = await createStreamTournament();
		const firstEntryId = await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: CAST_ACCOUNT,
		});
		const secondEntryId = await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: CAST_ACCOUNT,
		});

		for (const move of [
			{ entryId: firstEntryId, direction: "DOWN" },
			{ entryId: secondEntryId, direction: "UP" },
		] as const) {
			assertResponseErrored(
				await callMutationAnswer(
					() =>
						mutations.moveInQueue({ tournamentId: Number(params.id), ...move }),
					{ user: organizerId() },
				),
				"keeps its place",
			);
		}
		expect((await queueOf(tournamentId)).map((entry) => entry.matchId)).toEqual(
			[first, second],
		);
	});
});
