import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "../TournamentStationRepository.server";
import { createStartedLanTournament } from "../tests/fixtures";
import { autoAssignStations } from "./autoAssignStations.server";

const users = UserFactory.pool();

const createTournament = (
	args: Partial<Parameters<typeof createStartedLanTournament>[0]> = {},
) =>
	createStartedLanTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids().slice(1), 4),
		...args,
	});

const assignAndRead = async (tournamentId: number) => {
	await autoAssignStations(await tournamentFromDB(tournamentId));

	return TournamentStationRepository.findMatchPlacementsByTournamentId(
		tournamentId,
	);
};

const streamQueueOf = async (tournamentId: number) =>
	(await tournamentFromDB(tournamentId)).ctx.streamQueue.map((entry) => ({
		matchId: entry.matchId,
		isOnStream: entry.isOnStream,
	}));

describe("autoAssignStations", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the playable matches on the stations", async () => {
		const {
			tournamentId,
			stationIds: [firstStationId, secondStationId],
			semifinalIds: [first, second],
		} = await createTournament();

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId: firstStationId, isAutoAssigned: 1 },
			{ matchId: second, stationId: secondStationId, isAutoAssigned: 1 },
		]);
	});

	test("queues one match at a time on a lone station", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createTournament({ stationNames: ["Main stage"] });

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 1 },
		]);

		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 1 },
			{ matchId: second, stationId, isAutoAssigned: 1 },
		]);
	});

	test("puts the final on a station a team just left", async () => {
		const {
			tournamentId,
			stationIds: [firstStationId, secondStationId],
			semifinalIds: [first, second],
			finalId,
		} = await createTournament({
			stationNames: ["Station 1", "Station 2", "Station 3"],
		});
		await assignAndRead(tournamentId);

		await TournamentFactory.playMatches(tournamentId, {
			matchIds: [first, second],
		});

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId: firstStationId, isAutoAssigned: 1 },
			{ matchId: finalId, stationId: firstStationId, isAutoAssigned: 1 },
			{ matchId: second, stationId: secondStationId, isAutoAssigned: 1 },
		]);
	});

	test("puts a playable match in front of a match queued before its teams are known", async () => {
		const {
			tournamentId,
			stationIds: [firstStationId, secondStationId],
			semifinalIds: [first, second],
			finalId,
		} = await createTournament();
		await TournamentMatchStationFactory.create({
			matchId: finalId,
			stationId: firstStationId,
		});

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId: firstStationId, isAutoAssigned: 1 },
			{ matchId: finalId, stationId: firstStationId, isAutoAssigned: 0 },
			{ matchId: second, stationId: secondStationId, isAutoAssigned: 1 },
		]);
	});

	test("leaves the stream station and the matches of its stream queue alone", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
		} = await createTournament({
			stationNames: ["Main stage", "Station 1"],
			streamAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 1 },
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("places a match flagged in the stream station's queue (queued for other teams) on another station", async () => {
		const {
			tournamentId,
			stationIds: [, stationId],
			semifinalIds: [first, second],
		} = await createTournament({
			stationNames: ["Main stage", "Station 1"],
			streamAccount: "lan_cast",
		});
		const secondMatch = (
			await tournamentFromDB(tournamentId)
		).brackets[0].data.match.find((match) => match.id === second)!;
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
			queuedTeamIds: [secondMatch.opponent1!.id!, secondMatch.opponent2!.id!],
		});

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 1 },
		]);
		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: first, isOnStream: false },
		]);
	});

	test("puts the match the stream station plays on stream", async () => {
		const {
			tournamentId,
			semifinalIds: [first, second],
			finalId,
		} = await createTournament({
			stationNames: ["Main stage"],
			streamAccount: "lan_cast",
		});
		for (const matchId of [finalId, first, second]) {
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId,
				twitchAccount: "lan_cast",
			});
		}

		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: finalId, isOnStream: false },
			{ matchId: first, isOnStream: true },
			{ matchId: second, isOnStream: false },
		]);
	});

	test("keeps the on-stream match of the stream station while it is played, then moves on to the next", async () => {
		const {
			tournamentId,
			semifinalIds: [first, second],
		} = await createTournament({
			stationNames: ["Main stage"],
			streamAccount: "lan_cast",
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});

		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: first, isOnStream: true },
			{ matchId: second, isOnStream: false },
		]);

		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });
		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: second, isOnStream: true },
		]);
	});

	test("keeps the finished match on stream when nothing queued can be played yet", async () => {
		const {
			tournamentId,
			semifinalIds: [first],
			finalId,
		} = await createTournament({
			stationNames: ["Main stage"],
			streamAccount: "lan_cast",
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });

		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: first, isOnStream: true },
			{ matchId: finalId, isOnStream: false },
		]);
	});

	test("an on-stream match that can't be played yet goes back in front of the queue when the station plays another", async () => {
		const {
			tournamentId,
			semifinalIds: [first, second],
			finalId,
		} = await createTournament({
			stationNames: ["Main stage"],
			streamAccount: "lan_cast",
		});
		for (const matchId of [first, second]) {
			await TournamentFactory.queueMatch({
				tournamentId,
				matchId,
				twitchAccount: "lan_cast",
			});
		}
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: "lan_cast",
		});

		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: finalId, isOnStream: false },
			{ matchId: first, isOnStream: true },
			{ matchId: second, isOnStream: false },
		]);
	});

	test("puts nothing on stream on a channel no station is linked to", async () => {
		const {
			tournamentId,
			semifinalIds: [first],
		} = await createTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});

		await assignAndRead(tournamentId);

		expect(await streamQueueOf(tournamentId)).toEqual([
			{ matchId: first, isOnStream: false },
		]);
	});

	test("places the matches of a cast account's stream queue when no station is linked to it", async () => {
		const {
			tournamentId,
			stationIds: [firstStationId, secondStationId],
			semifinalIds: [first, second],
		} = await createTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});

		expect(await assignAndRead(tournamentId)).toEqual([
			{ matchId: first, stationId: firstStationId, isAutoAssigned: 1 },
			{ matchId: second, stationId: secondStationId, isAutoAssigned: 1 },
		]);
	});

	test("does nothing in a tournament without stations", async () => {
		const { tournamentId } = await createTournament({ stationNames: [] });

		expect(await assignAndRead(tournamentId)).toEqual([]);
	});

	test("does nothing with auto-assignment turned off", async () => {
		const { tournamentId } = await createTournament({ autoAssign: false });

		expect(await assignAndRead(tournamentId)).toEqual([]);
	});
});
