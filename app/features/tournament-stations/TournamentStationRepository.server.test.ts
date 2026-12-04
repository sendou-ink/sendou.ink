import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as TournamentAuditLogRepository from "~/features/tournament/TournamentAuditLogRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentStationRepository from "./TournamentStationRepository.server";
import { createStartedLanTournament } from "./tests/fixtures";

const users = UserFactory.pool();

const station = (name: string, id: number | null = null) => ({
	id,
	name,
	locationNote: null,
	castAccount: null,
});

describe("TournamentStationRepository.setStations", () => {
	beforeEach(async () => {
		await users.create(1);
	});

	test("saves the stations in the given order", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});

		await TournamentStationRepository.setStations({
			tournamentId: tournament.id,
			autoAssign: true,
			stations: [
				{
					id: null,
					name: "Main stage",
					locationNote: "On stage",
					castAccount: null,
				},
				station("Station 1"),
			],
		});

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toMatchObject([
			{ name: "Main stage", locationNote: "On stage" },
			{ name: "Station 1", locationNote: null },
		]);
	});

	test("keeps the ids of edited stations and deletes the ones left out", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		await TournamentStationRepository.setStations({
			tournamentId: tournament.id,
			autoAssign: true,
			stations: [station("A"), station("B"), station("C")],
		});
		const [a, , c] = await TournamentStationRepository.findAllByTournamentId(
			tournament.id,
		);

		await TournamentStationRepository.setStations({
			tournamentId: tournament.id,
			autoAssign: true,
			stations: [station("C renamed", c.id), station("D"), station("A", a.id)],
		});

		const stations = await TournamentStationRepository.findAllByTournamentId(
			tournament.id,
		);
		expect(stations.map((s) => s.name)).toEqual(["C renamed", "D", "A"]);
		expect(stations[0].id).toBe(c.id);
		expect(stations[2].id).toBe(a.id);
	});

	test("leaves another tournament's stations alone", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		const otherTournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		await TournamentStationRepository.setStations({
			tournamentId: otherTournament.id,
			autoAssign: true,
			stations: [station("Other")],
		});
		const [otherStation] =
			await TournamentStationRepository.findAllByTournamentId(
				otherTournament.id,
			);

		await TournamentStationRepository.setStations({
			tournamentId: tournament.id,
			autoAssign: true,
			stations: [station("Hijacked", otherStation.id)],
		});

		expect(
			await TournamentStationRepository.findAllByTournamentId(
				otherTournament.id,
			),
		).toMatchObject([{ id: otherStation.id, name: "Other" }]);
	});

	test("saves whether stations are auto-assigned, keeping the other settings", async () => {
		const tournament = await TournamentFactory.create({
			authorId: users.id(1),
		});
		const before = await TournamentRepository.findById(tournament.id);

		await TournamentStationRepository.setStations({
			tournamentId: tournament.id,
			autoAssign: false,
			stations: [],
		});

		const after = await TournamentRepository.findById(tournament.id);
		expect(after?.settings).toEqual({
			...before?.settings,
			autoAssignStations: false,
		});
	});
});

describe("TournamentStationRepository.moveMatch", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	const createTournament = () =>
		createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
		});

	const queueOf = async (tournamentId: number, stationId: number) =>
		(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			)
		)
			.filter((row) => row.stationId === stationId)
			.map((row) => row.matchId);

	test("puts the match in the station's queue at the index", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
			finalId,
		} = await createTournament();
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		await TournamentMatchStationFactory.create({ matchId: finalId, stationId });

		await TournamentStationRepository.moveMatch({
			matchId: second,
			stationId,
			index: 1,
		});

		expect(await queueOf(tournamentId, stationId)).toEqual([
			first,
			second,
			finalId,
		]);
	});

	test("takes the match off its previous station", async () => {
		const {
			tournamentId,
			stationIds: [fromStationId, toStationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await TournamentMatchStationFactory.create({
			matchId,
			stationId: fromStationId,
		});

		await TournamentStationRepository.moveMatch({
			matchId,
			stationId: toStationId,
			index: 0,
		});

		expect(await queueOf(tournamentId, fromStationId)).toEqual([]);
		expect(await queueOf(tournamentId, toStationId)).toEqual([matchId]);
	});

	test("keeps the match in Waiting when moved to none", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await TournamentMatchStationFactory.create({ matchId, stationId });

		await TournamentStationRepository.moveMatch({
			matchId,
			stationId: null,
			index: 0,
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([{ matchId, stationId: null, isAutoAssigned: 0 }]);
	});

	test("logs nothing to the audit log without `audit`", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [matchId],
		} = await createTournament();

		await TournamentStationRepository.moveMatch({
			matchId,
			stationId,
			index: 0,
		});

		expect(
			await TournamentAuditLogRepository.countByTournamentId({
				tournamentId,
				type: "MATCH_STATION_CHANGED",
			}),
		).toBe(0);
	});

	test("counts the index among unfinished matches, keeping finished ones first", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
			finalId,
		} = await createTournament();
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });
		await TournamentMatchStationFactory.create({ matchId: finalId, stationId });

		await TournamentStationRepository.moveMatch({
			matchId: second,
			stationId,
			index: 0,
		});

		expect(await queueOf(tournamentId, stationId)).toEqual([
			first,
			second,
			finalId,
		]);
	});

	test("leaves the match where it was when the station was deleted meanwhile", async () => {
		const {
			tournamentId,
			stationIds: [stationId, deletedStationId],
			semifinalIds: [matchId],
		} = await createTournament();
		await TournamentMatchStationFactory.create({ matchId, stationId });
		await TournamentStationRepository.setStations({
			tournamentId,
			autoAssign: false,
			stations: [station("Station 1", stationId)],
		});

		const moved = await TournamentStationRepository.moveMatch({
			matchId,
			stationId: deletedStationId,
			index: 0,
		});

		expect(moved).toBe(false);
		expect(await queueOf(tournamentId, stationId)).toEqual([matchId]);
	});
});

describe("TournamentStationRepository.reorderQueuedMatch", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("moves the match within its queue, keeping it auto-assigned", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
		});
		await TournamentStationRepository.insertAutoAssignedMatches([
			{ matchId: first, stationId },
		]);
		await TournamentMatchStationFactory.create({ matchId: second, stationId });

		await TournamentStationRepository.reorderQueuedMatch({
			matchId: first,
			index: 1,
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: second, stationId, isAutoAssigned: 0 },
			{ matchId: first, stationId, isAutoAssigned: 1 },
		]);
	});
});

describe("TournamentStationRepository.insertAutoAssignedMatches", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("puts the matches in front of the unfinished queue, auto-assigned until moved by hand", async () => {
		const {
			tournamentId,
			stationIds: [stationId],
			semifinalIds: [first, second],
			finalId,
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
		});
		await TournamentMatchStationFactory.create({ matchId: finalId, stationId });

		await TournamentStationRepository.insertAutoAssignedMatches([
			{ matchId: first, stationId },
			{ matchId: second, stationId },
		]);
		await TournamentStationRepository.moveMatch({
			matchId: first,
			stationId,
			index: 0,
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 0 },
			{ matchId: second, stationId, isAutoAssigned: 1 },
			{ matchId: finalId, stationId, isAutoAssigned: 0 },
		]);
	});
});

describe("TournamentStationRepository.findMatchPlacementsByTournamentId", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("a stream station's queue is its channel's stream queue, the on-stream match first", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first, second],
			finalId,
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage", "Station 1"],
			autoAssign: false,
			streamAccount: "lan_cast",
		});
		await TournamentMatchStationFactory.create({ matchId: first, stationId });
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: finalId,
			twitchAccount: "lan_cast",
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId, isAutoAssigned: 0 },
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
			{ matchId: finalId, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("queueing a match on a stream station's channel takes it off its station", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId, stationId],
			semifinalIds: [first],
		} = await createStartedLanTournament({
			authorId: users.id(1),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage", "Station 1"],
			autoAssign: false,
			streamAccount: "lan_cast",
		});
		await TournamentMatchStationFactory.create({ matchId: first, stationId });

		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});

		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});
});
