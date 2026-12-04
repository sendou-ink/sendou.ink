import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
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
	(await TournamentMatchRepository.findMatchById(matchId))?.startedAt;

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
			playedAt: new Date("2026-01-01T12:00:00Z"),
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
			playedAt: new Date("2026-01-01T12:00:00Z"),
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
