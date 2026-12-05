import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as CalendarEventVenueFactory from "~/db/seed/factories/CalendarEventVenueFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as TournamentMatchStationFactory from "~/db/seed/factories/TournamentMatchStationFactory";
import * as TournamentStationFactory from "~/db/seed/factories/TournamentStationFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { tournamentFromDB } from "~/features/tournament-bracket/core/Tournament.server";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import { createStartedLanTournament } from "~/features/tournament-stations/tests/fixtures";
import type { stationsFormSchema } from "~/features/tournament-stations/tournament-stations-schemas";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import { action } from "./to.$id.admin.stations.server";

const stationsAction = wrappedAction<typeof stationsFormSchema>({
	action,
	isJsonSubmission: true,
});

const users = UserFactory.pool();
const organizerId = () => users.id(1);

const createTournament = async ({ isLan }: { isLan: boolean }) => {
	const tournament = await TournamentFactory.create({
		authorId: organizerId(),
	});
	if (isLan) {
		await CalendarEventVenueFactory.create({ eventId: tournament.eventId });
	}

	return tournament;
};

const station = (
	name: string,
	{
		stationId,
		locationNote = null,
		castAccount = null,
	}: {
		stationId?: number;
		locationNote?: string | null;
		castAccount?: string | null;
	} = {},
) => ({ stationId, name, locationNote, castAccount });

describe("stations action", () => {
	beforeEach(async () => {
		await users.create(17);
	});

	test("saves the stations in the given order", async () => {
		const tournament = await createTournament({ isLan: true });

		await stationsAction(
			{
				loadedStationIds: [],
				autoAssign: true,
				stations: [
					station("Main stage", { locationNote: "On stage" }),
					station("Station 1"),
				],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toMatchObject([
			{ name: "Main stage", locationNote: "On stage" },
			{ name: "Station 1", locationNote: null },
		]);
	});

	test("links a station to a cast account", async () => {
		const tournament = await createTournament({ isLan: true });
		await TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: "lan_cast",
		});

		await stationsAction(
			{
				loadedStationIds: [],
				autoAssign: true,
				stations: [
					station("Main stage", { castAccount: "TWITCH:lan_cast" }),
					station("Station 1"),
				],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toMatchObject([
			{
				name: "Main stage",
				castAccount: { platform: "TWITCH", account: "lan_cast" },
			},
			{ name: "Station 1", castAccount: null },
		]);
	});

	test.each([
		{
			why: "two stations share a cast account",
			stations: [
				station("Stream", { castAccount: "TWITCH:lan_cast" }),
				station("Stream 2", { castAccount: "TWITCH:lan_cast" }),
			],
			field: "stations[1].castAccount",
			error: "forms:errors.stationCastAccountNotUnique",
		},
		{
			why: "the cast account isn't the tournament's",
			stations: [station("Stream", { castAccount: "TWITCH:someone_else" })],
			field: "stations[0].castAccount",
			error: "forms:errors.stationCastAccountUnknown",
		},
	])("rejects the save when $why", async ({ stations, field, error }) => {
		const tournament = await createTournament({ isLan: true });
		await TournamentFactory.addCastAccount({
			tournamentId: tournament.id,
			twitchAccount: "lan_cast",
		});

		const res = await stationsAction(
			{ loadedStationIds: [], autoAssign: true, stations },
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(res.fieldErrors[field]).toBe(error);
		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toEqual([]);
	});

	test("a station linked to a cast account keeps its matches, in front of the channel's queue", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId, otherStationId],
			semifinalIds: [first, second],
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			autoAssign: false,
		});
		await TournamentMatchStationFactory.create({
			matchId: first,
			stationId: streamStationId,
		});
		await TournamentFactory.queueMatch({
			tournamentId,
			matchId: second,
			twitchAccount: "lan_cast",
		});

		await stationsAction(
			{
				loadedStationIds: [streamStationId, otherStationId],
				autoAssign: false,
				stations: [
					station("Main stage", {
						stationId: streamStationId,
						castAccount: "TWITCH:lan_cast",
					}),
					station("Station 2", { stationId: otherStationId }),
				],
			},
			{ user: organizerId(), params: { id: String(tournamentId) } },
		);

		expect(
			(await tournamentFromDB(tournamentId)).ctx.streamQueue.map(
				(entry) => entry.matchId,
			),
		).toEqual([first, second]);
		expect(
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			),
		).toEqual([
			{ matchId: first, stationId: streamStationId, isAutoAssigned: 0 },
			{ matchId: second, stationId: streamStationId, isAutoAssigned: 0 },
		]);
	});

	test("refuses unlinking or deleting a stream station that is playing a match", async () => {
		const {
			tournamentId,
			stationIds: [streamStationId, otherStationId],
			semifinalIds: [first],
		} = await createStartedLanTournament({
			authorId: organizerId(),
			teamRosters: R.chunk(users.ids().slice(1), 4),
			stationNames: ["Main stage", "Station 2"],
			autoAssign: false,
			streamAccount: "lan_cast",
		});
		await TournamentFactory.castMatch({
			tournamentId,
			matchId: first,
			twitchAccount: "lan_cast",
		});
		const save = (stations: ReturnType<typeof station>[]) =>
			stationsAction(
				{
					loadedStationIds: [streamStationId, otherStationId],
					autoAssign: false,
					stations,
				},
				{ user: organizerId(), params: { id: String(tournamentId) } },
			);
		const other = station("Station 2", { stationId: otherStationId });

		for (const stations of [
			[station("Main stage", { stationId: streamStationId }), other],
			[other],
		]) {
			assertResponseErrored(
				await save(stations),
				"Main stage is playing a match of its stream queue",
			);
		}
		expect(
			await TournamentStationRepository.findAllByTournamentId(tournamentId),
		).toMatchObject([
			{ id: streamStationId, castAccount: { account: "lan_cast" } },
			{ id: otherStationId, castAccount: null },
		]);

		await TournamentFactory.playMatches(tournamentId, { matchIds: [first] });
		await save([other]);

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournamentId),
		).toMatchObject([{ id: otherStationId }]);
	});

	test("rejects names that repeat", async () => {
		const tournament = await createTournament({ isLan: true });

		const res = await stationsAction(
			{
				loadedStationIds: [],
				autoAssign: true,
				stations: [station("Station 1"), station("station 1")],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(res.fieldErrors["stations[1].name"]).toBe(
			"forms:errors.stationNameNotUnique",
		);
		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toEqual([]);
	});

	test("rejects editing another tournament's station", async () => {
		const tournament = await createTournament({ isLan: true });
		const otherTournament = await createTournament({ isLan: true });
		const otherStation = await TournamentStationFactory.create({
			tournamentId: otherTournament.id,
			name: "Other",
		});

		const res = await stationsAction(
			{
				loadedStationIds: [],
				autoAssign: true,
				stations: [station("Hijacked", { stationId: otherStation.id })],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(res.fieldErrors["stations[0].name"]).toBe("Unknown station");
	});

	test("saving no stations clears them", async () => {
		const tournament = await createTournament({ isLan: true });
		const loadedStationIds = [
			(
				await TournamentStationFactory.create({
					tournamentId: tournament.id,
					name: "Station 1",
				})
			).id,
			(
				await TournamentStationFactory.create({
					tournamentId: tournament.id,
					name: "Station 2",
				})
			).id,
		];

		await stationsAction(
			{ loadedStationIds, autoAssign: true, stations: [] },
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toEqual([]);
	});

	test("rejects saving a form that doesn't know of a station added meanwhile", async () => {
		const tournament = await createTournament({ isLan: true });
		const loaded = await TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 1",
		});
		await TournamentStationFactory.create({
			tournamentId: tournament.id,
			name: "Station 2",
		});

		const res = await stationsAction(
			{
				loadedStationIds: [loaded.id],
				autoAssign: true,
				stations: [station("Station 1", { stationId: loaded.id })],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		assertResponseErrored(res, "changed by someone else");
		expect(
			await TournamentStationRepository.findAllByTournamentId(tournament.id),
		).toHaveLength(2);
	});

	test("rejects an online tournament", async () => {
		const tournament = await createTournament({ isLan: false });

		const res = await stationsAction(
			{
				loadedStationIds: [],
				autoAssign: true,
				stations: [station("Station 1")],
			},
			{ user: organizerId(), params: { id: String(tournament.id) } },
		);

		assertResponseErrored(res, "Stations can't be edited");
	});
});
