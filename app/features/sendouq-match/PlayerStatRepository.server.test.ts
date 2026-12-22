import { add } from "date-fns";
import * as R from "remeda";
import { beforeEach, describe, expect, test } from "vitest";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
import * as MapResults from "./core/MapResults";
import * as PlayerStatRepository from "./PlayerStatRepository.server";

const SEASON = Seasons.currentOrPrevious()!.nth;
const DAY = add(Seasons.nthToDateRange(SEASON).starts, { hours: 1 });

const users = UserFactory.pool();
const playerId = () => users.id(1);
const mateIds = () => users.ids().slice(1, FULL_GROUP_SIZE);
const enemyIds = () => users.ids().slice(FULL_GROUP_SIZE);

describe("PlayerStatRepository.findSeasonSetParticipantsByUserId", () => {
	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 2);
	});

	test("returns every other player of a SendouQ set once, typed by their side", async () => {
		await SQMatchFactory.create(
			{
				alphaUserIds: [playerId(), ...mateIds()],
				bravoUserIds: enemyIds(),
			},
			{ isConcluded: true, createdAt: DAY },
		);

		const participants =
			await PlayerStatRepository.findSeasonSetParticipantsByUserId({
				userId: playerId(),
				season: SEASON,
			});

		expect(
			participants.toSorted((a, b) => a.otherUserId - b.otherUserId),
		).toEqual([
			...mateIds().map((otherUserId) => ({
				otherUserId,
				type: "MATE",
				playedAt: expect.any(Number),
			})),
			...enemyIds().map((otherUserId) => ({
				otherUserId,
				type: "ENEMY",
				playedAt: expect.any(Number),
			})),
		]);
	});

	test("returns nothing for another season", async () => {
		await SQMatchFactory.create(
			{
				alphaUserIds: [playerId(), ...mateIds()],
				bravoUserIds: enemyIds(),
			},
			{ isConcluded: true, createdAt: DAY },
		);

		const participants =
			await PlayerStatRepository.findSeasonSetParticipantsByUserId({
				userId: playerId(),
				season: SEASON + 1,
			});

		expect(participants).toEqual([]);
	});
});

describe("PlayerStatRepository.findPlayerResultsByUserId", () => {
	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 2);
	});

	const playSendouQ = () =>
		SQMatchFactory.create(
			{
				alphaUserIds: [playerId(), ...mateIds()],
				bravoUserIds: enemyIds(),
			},
			{ isConcluded: true, createdAt: DAY },
		);
	const playTournament = (playedOut: "all" | 0) =>
		TournamentFactory.createPlayed(
			{ authorId: playerId() },
			{ teamRosters: [[playerId(), ...mateIds()], enemyIds()], playedOut },
		);
	const setsCount = ({ wins, losses }: { wins: number; losses: number }) =>
		wins + losses;

	test("adds up SendouQ and tournament sets", async () => {
		await playSendouQ();
		const { sets: sendouqSets } =
			await PlayerStatRepository.findPlayerResultsByUserId({
				userId: playerId(),
			});
		await playTournament("all");

		const { sets, mates, enemies } =
			await PlayerStatRepository.findPlayerResultsByUserId({
				userId: playerId(),
			});

		expect(setsCount(sendouqSets)).toBe(1);
		expect(setsCount(sets)).toBeGreaterThan(1);
		expect(new Set(mates.map((mate) => mate.otherUserId))).toEqual(
			new Set(mateIds()),
		);
		expect(new Set(enemies.map((enemy) => enemy.otherUserId))).toEqual(
			new Set(enemyIds()),
		);
		for (const { setWins, setLosses } of [...mates, ...enemies]) {
			expect({ wins: setWins, losses: setLosses }).toEqual(sets);
		}
	});

	test("leaves out a tournament that is not finalized", async () => {
		await playTournament(0);

		const { sets, mates } =
			await PlayerStatRepository.findPlayerResultsByUserId({
				userId: playerId(),
			});

		expect(setsCount(sets)).toBe(0);
		expect(mates).toEqual([]);
	});

	test("leaves out other seasons", async () => {
		await playSendouQ();
		await playTournament("all");

		const { sets, enemies } =
			await PlayerStatRepository.findPlayerResultsByUserId({
				userId: playerId(),
				season: SEASON + 1,
			});

		expect(setsCount(sets)).toBe(0);
		expect(enemies).toEqual([]);
	});
});

describe("PlayerStatRepository.findMapResultsByUserId", () => {
	const TOURNAMENT_MAPS: TournamentFactory.RoundMaps = {
		type: "BEST_OF",
		count: 3,
		list: [
			{ mode: "SZ", stageId: 1 },
			{ mode: "TC", stageId: 2 },
			{ mode: "RM", stageId: 3 },
		],
	};

	beforeEach(async () => {
		await users.create(FULL_GROUP_SIZE * 4);
	});

	const opposingIds = () =>
		users.ids().slice(FULL_GROUP_SIZE, FULL_GROUP_SIZE * 2);
	const tournamentRosters = () => R.chunk(users.ids(), FULL_GROUP_SIZE);

	/** The first four of the maps are played, alpha winning each. */
	const playSendouQ = ({ won }: { won: boolean }) => {
		const ownGroup = [playerId(), ...mateIds()];

		return SQMatchFactory.create(
			{
				alphaUserIds: won ? ownGroup : opposingIds(),
				bravoUserIds: won ? opposingIds() : ownGroup,
				mapList: [
					{ mode: "SZ", stageId: 1, source: "BOTH" },
					{ mode: "SZ", stageId: 1, source: "BOTH" },
					{ mode: "TC", stageId: 2, source: "BOTH" },
					{ mode: "RM", stageId: 3, source: "BOTH" },
					{ mode: "CB", stageId: 4, source: "BOTH" },
					{ mode: "CB", stageId: 5, source: "BOTH" },
					{ mode: "CB", stageId: 6, source: "BOTH" },
				],
			},
			{ isConcluded: true, createdAt: DAY },
		);
	};

	const mapResults = async (userId: number, seasons: number[] = [SEASON]) =>
		R.sortBy(
			await PlayerStatRepository.findMapResultsByUserId({ userId, seasons }),
			(result) => result.stageId,
		);

	test("counts the played maps of SendouQ sets won and lost", async () => {
		await playSendouQ({ won: true });
		await playSendouQ({ won: true });
		await playSendouQ({ won: false });

		expect(await mapResults(playerId())).toEqual([
			{ mode: "SZ", stageId: 1, wins: 4, losses: 2 },
			{ mode: "TC", stageId: 2, wins: 2, losses: 1 },
			{ mode: "RM", stageId: 3, wins: 2, losses: 1 },
		]);
	});

	test("adds the maps of a finalized tournament to those of SendouQ", async () => {
		await playSendouQ({ won: true });
		await TournamentFactory.createPlayed(
			{ authorId: playerId() },
			{
				teamRosters: tournamentRosters().slice(0, 2),
				playedOut: "all",
				maps: TOURNAMENT_MAPS,
			},
		);

		const results = await mapResults(playerId());

		// the top seed wins every map, so every set ends after two
		const [splatZones, towerControl, rainmaker] = results;
		expect(splatZones.wins).toBeGreaterThan(2);
		expect(towerControl.wins - 1).toBe(splatZones.wins - 2);
		expect(rainmaker.wins).toBe(1);
		expect(MapResults.total(results).losses).toBe(0);
	});

	test("leaves out a set the organizer ended early", async () => {
		const { id: tournamentId } = await TournamentFactory.createPlayed(
			{ authorId: playerId() },
			{ teamRosters: tournamentRosters(), playedOut: [] },
		);
		await TournamentFactory.startBracket(tournamentId, {
			maps: TOURNAMENT_MAPS,
		});
		await TournamentFactory.playMatches(tournamentId, { mapCount: 1 });
		await TournamentFactory.endSets(tournamentId);
		let playedCount = 0;
		do {
			playedCount = (await TournamentFactory.playMatches(tournamentId)).length;
		} while (playedCount > 0);
		await TournamentFactory.finalize(tournamentId);

		const [splatZones, towerControl] = await mapResults(playerId());

		// only the map of the ended set was a lone Splat Zones
		expect(splatZones.wins).toBeGreaterThan(0);
		expect(splatZones.wins).toBe(towerControl.wins);
	});

	test("leaves out a tournament that is not finalized", async () => {
		await TournamentFactory.createPlayed(
			{ authorId: playerId() },
			{ teamRosters: tournamentRosters().slice(0, 2), playedOut: 0 },
		);

		expect(await mapResults(playerId())).toEqual([]);
	});

	test("covers every season asked for and no other", async () => {
		await playSendouQ({ won: true });

		expect(await mapResults(playerId(), [SEASON - 1, SEASON])).toHaveLength(3);
		expect(await mapResults(playerId(), [SEASON - 1])).toEqual([]);
		expect(await mapResults(playerId(), [])).toEqual([]);
	});
});
