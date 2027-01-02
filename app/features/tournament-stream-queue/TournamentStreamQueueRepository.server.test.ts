import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as BracketRepository from "~/features/tournament-bracket/BracketRepository.server";
import {
	clearTournamentDataCache,
	tournamentFromDB,
} from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import { DuplicateEntryError } from "~/utils/errors";
import * as TournamentStreamQueueRepository from "./TournamentStreamQueueRepository.server";
import {
	CAST_ACCOUNT,
	createStartedTournament,
	OTHER_CAST_ACCOUNT,
} from "./tests/fixtures";

const users = UserFactory.pool();

const createTournament = () =>
	createStartedTournament({
		authorId: users.id(1),
		teamRosters: R.chunk(users.ids(17).slice(1), 4),
	});

const queue = (tournamentId: number, matchId: number, isHeld = false) =>
	TournamentFactory.queueMatch({
		tournamentId,
		matchId,
		twitchAccount: CAST_ACCOUNT,
		isHeld,
	});

const startedAtOf = async (matchId: number) =>
	(await TournamentMatchRepository.findMatchById(matchId))?.startedAt
		?.epochMilliseconds;

describe("TournamentStreamQueueRepository.putOnStreamById", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("releases a held match, restarting its deadline", async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
		} = await createTournament();
		await TournamentFactory.backdateMatch({
			matchId: semifinalId,
			playedAt: Temporal.Instant.from("2026-01-01T12:00:00Z"),
		});
		const startedAtBefore = await startedAtOf(semifinalId);
		const entryId = await TournamentFactory.queueMatch({
			tournamentId,
			matchId: semifinalId,
			twitchAccount: CAST_ACCOUNT,
			isHeld: true,
		});

		await TournamentStreamQueueRepository.putOnStreamById(entryId);

		const tournament = await TournamentRepository.findById(tournamentId);
		expect(tournament?.streamQueue).toMatchObject([
			{ id: entryId, isHeld: false, isOnStream: true },
		]);
		expect(await startedAtOf(semifinalId)).toBeGreaterThan(
			startedAtBefore ?? Number.POSITIVE_INFINITY,
		);
	});

	test("removes the match on stream before it, or with requeuePrevious puts it back in front of the queue", async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();
		const [firstEntryId, secondEntryId, finalEntryId] = [
			await queue(tournamentId, firstId),
			await queue(tournamentId, secondId),
			await queue(tournamentId, finalId),
		];
		const queued = async () =>
			(await TournamentRepository.findById(tournamentId))?.streamQueue.map(
				(entry) => ({ matchId: entry.matchId, isOnStream: entry.isOnStream }),
			);
		await TournamentStreamQueueRepository.putOnStreamById(secondEntryId);

		await TournamentStreamQueueRepository.putOnStreamById(finalEntryId, {
			requeuePrevious: true,
		});

		expect(await queued()).toEqual([
			{ matchId: secondId, isOnStream: false },
			{ matchId: firstId, isOnStream: false },
			{ matchId: finalId, isOnStream: true },
		]);

		await TournamentStreamQueueRepository.putOnStreamById(firstEntryId);

		expect(await queued()).toEqual([
			{ matchId: secondId, isOnStream: false },
			{ matchId: firstId, isOnStream: true },
		]);
	});
});

describe("TournamentStreamQueueRepository.findStreamStationQueues", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const createStreamTournament = () =>
		createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			autoAssign: false,
			streamAccount: CAST_ACCOUNT,
		});

	test("is the stream station's channel's queue, the on-stream match first", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId],
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createStreamTournament();
		await queue(tournamentId, finalId);
		await queue(tournamentId, firstId);
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: secondId,
			twitchAccount: CAST_ACCOUNT,
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual(
			[secondId, finalId, firstId].map((matchId) => ({
				matchId,
				stationId: streamStationId,
				isAutoAssigned: 0,
			})),
		);
	});

	test("leaves out a match that no longer has the teams it was queued for", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId],
			semifinalIds: [firstId, secondId],
		} = await createStreamTournament();
		const tournament = await tournamentFromDB(tournamentId);
		const teamIdsOf = (matchId: number) => {
			const match = tournament.brackets[0].data.match.find(
				(candidate) => candidate.id === matchId,
			)!;

			return [match.opponent1!.id!, match.opponent2!.id!] as [number, number];
		};
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
			queuedTeamIds: teamIdsOf(secondId),
		});
		await queue(tournamentId, secondId);

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: secondId, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});
});

describe("TournamentStreamQueueRepository.moveById", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	/** The first semifinal on stream, the second semifinal and the final queued after it. */
	const createQueue = async () => {
		const {
			tournamentId,
			semifinalIds: [firstId, secondId],
			finalId,
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: firstId,
			twitchAccount: CAST_ACCOUNT,
		});
		const secondEntryId = await queue(tournamentId, secondId);
		const finalEntryId = await queue(tournamentId, finalId);

		return {
			tournamentId,
			firstId,
			secondId,
			finalId,
			secondEntryId,
			finalEntryId,
		};
	};

	const orderOf = async (tournamentId: number) =>
		(await TournamentRepository.findById(tournamentId))?.streamQueue.map(
			(entry) => [entry.matchId, entry.isOnStream],
		);

	test("swaps the entry with the one before it, the on-stream entry keeping its place", async () => {
		const { tournamentId, firstId, secondId, finalId, finalEntryId } =
			await createQueue();

		await TournamentStreamQueueRepository.moveById({
			id: finalEntryId,
			direction: "UP",
		});

		expect(await orderOf(tournamentId)).toEqual([
			[firstId, true],
			[finalId, false],
			[secondId, false],
		]);
	});

	test.each([
		{ why: "up from the first queued", entry: "second", direction: "UP" },
		{ why: "down from the last", entry: "final", direction: "DOWN" },
	] as const)("does nothing moving $why", async ({ entry, direction }) => {
		const queued = await createQueue();
		const before = await orderOf(queued.tournamentId);

		await TournamentStreamQueueRepository.moveById({
			id: entry === "second" ? queued.secondEntryId : queued.finalEntryId,
			direction,
		});

		expect(await orderOf(queued.tournamentId)).toEqual(before);
	});
});

describe("TournamentStreamQueueRepository.deleteById", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("releases a held match, restarting its deadline", async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
		} = await createTournament();
		await TournamentFactory.backdateMatch({
			matchId: semifinalId,
			playedAt: Temporal.Instant.from("2026-01-01T12:00:00Z"),
		});
		const startedAtBefore = await startedAtOf(semifinalId);
		const entryId = await queue(tournamentId, semifinalId, true);

		await TournamentStreamQueueRepository.deleteById(entryId);

		expect(
			(await TournamentRepository.findById(tournamentId))?.streamQueue,
		).toEqual([]);
		expect(await startedAtOf(semifinalId)).toBeGreaterThan(
			startedAtBefore ?? Number.POSITIVE_INFINITY,
		);
	});

	test("keeps the start time of a match ended while held", async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
		} = await createTournament();
		const entryId = await queue(tournamentId, semifinalId, true);
		await TournamentFactory.endSets(tournamentId);
		await TournamentFactory.backdateMatch({
			matchId: semifinalId,
			playedAt: Temporal.Instant.from("2026-01-01T12:00:00Z"),
		});
		const startedAtBefore = await startedAtOf(semifinalId);

		await TournamentStreamQueueRepository.deleteById(entryId);

		expect(await startedAtOf(semifinalId)).toBe(startedAtBefore);
	});
});

describe("TournamentStreamQueueRepository.insert", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("throws for a match in a queue already", async () => {
		const { tournamentId, finalId } = await createTournament();
		await queue(tournamentId, finalId);

		await expect(
			TournamentStreamQueueRepository.insert({
				tournamentId,
				channel: { platform: "TWITCH", account: OTHER_CAST_ACCOUNT },
				matchId: finalId,
				pair: null,
				isHeld: false,
			}),
		).rejects.toThrow(DuplicateEntryError);
	});
});

describe("BracketRepository.resetBracket with a match on stream", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const resetWithSemifinalOnStream = async () => {
		const {
			tournamentId,
			semifinalIds: [semifinalId],
		} = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: semifinalId,
			twitchAccount: CAST_ACCOUNT,
		});
		const stageId = (await tournamentFromDB(tournamentId)).brackets[0].id;

		await BracketRepository.resetBracket(stageId);
		clearTournamentDataCache(tournamentId);

		return tournamentId;
	};

	test("takes the entry off stream, back to a queued pair", async () => {
		const tournamentId = await resetWithSemifinalOnStream();

		expect(
			(await TournamentRepository.findById(tournamentId))?.streamQueue,
		).toMatchObject([{ matchId: null, isOnStream: false, isHeld: false }]);
	});

	test("links the pair to its new match when the bracket is started again, held and not on stream", async () => {
		const tournamentId = await resetWithSemifinalOnStream();

		await TournamentFactory.startBracket(tournamentId);

		const [entry] =
			(await TournamentRepository.findById(tournamentId))?.streamQueue ?? [];
		expect(entry).toMatchObject({ isOnStream: false, isHeld: true });
		expect(entry.matchId).not.toBeNull();
	});
});

describe("TournamentRepository finalizing a tournament", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const queuedTournament = async () => {
		const { tournamentId, semifinalIds, finalId } = await createTournament();
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: semifinalIds[0],
			twitchAccount: CAST_ACCOUNT,
		});
		await queue(tournamentId, semifinalIds[1]);
		await queue(tournamentId, finalId, true);

		return { tournamentId, onStreamMatchId: semifinalIds[0] };
	};
	const streamQueueOf = async (tournamentId: number) =>
		(await TournamentRepository.findById(tournamentId))?.streamQueue;

	test("finalize empties the stream queues, keeping the match on stream", async () => {
		const { tournamentId, onStreamMatchId } = await queuedTournament();

		await TournamentRepository.finalize({
			tournamentId,
			season: 0,
			summary: {
				skills: [],
				seedingSkills: [],
				tournamentResults: [],
				setResults: new Map(),
			},
		});

		expect(await streamQueueOf(tournamentId)).toMatchObject([
			{ matchId: onStreamMatchId, isOnStream: true },
		]);
	});

	test("finalizeWithoutSummary empties the stream queues, keeping the match on stream", async () => {
		const { tournamentId, onStreamMatchId } = await queuedTournament();

		await TournamentRepository.finalizeWithoutSummary(tournamentId);

		expect(await streamQueueOf(tournamentId)).toMatchObject([
			{ matchId: onStreamMatchId, isOnStream: true },
		]);
	});

	test("leaves the queues of other tournaments alone", async () => {
		const { tournamentId } = await queuedTournament();
		const other = await queuedTournament();

		await TournamentRepository.finalizeWithoutSummary(tournamentId);

		expect(await streamQueueOf(other.tournamentId)).toHaveLength(3);
	});
});

describe("TournamentRepository.updateCastAccounts", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("drops the queues of the channels removed", async () => {
		const { tournamentId, finalId } = await createTournament();
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: CAST_ACCOUNT,
		});

		await TournamentRepository.updateCastAccounts({
			tournamentId,
			castAccounts: [],
		});

		expect(
			(await TournamentRepository.findById(tournamentId))?.streamQueue,
		).toEqual([]);
	});

	test("unlinks the stations of the channels removed, keeping the others", async () => {
		const {
			tournamentId,
			stationIds: [removedStationId, keptStationId],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids(17).slice(1), 4),
			stationNames: ["Main stage", "Side stage"],
			autoAssign: false,
			streamAccount: CAST_ACCOUNT,
		});
		const kept = await TournamentFactory.addCastAccount({
			tournamentId,
			twitchAccount: OTHER_CAST_ACCOUNT,
		});
		const stations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);
		await TournamentStationRepository.setStations({
			tournamentId,
			autoAssign: false,
			stations: stations.map((station) =>
				station.id === keptStationId
					? { ...station, castAccount: kept }
					: station,
			),
		});

		await TournamentRepository.updateCastAccounts({
			tournamentId,
			castAccounts: [{ ...kept, name: OTHER_CAST_ACCOUNT }],
		});

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournamentId),
		).toMatchObject([
			{ id: removedStationId, castAccount: null },
			{ id: keptStationId, castAccount: kept },
		]);
	});
});
