import { add } from "date-fns";
import { beforeEach, describe, expect, test } from "vitest";
import * as MapResultFactory from "~/db/seed/factories/MapResultFactory";
import * as SQMatchFactory from "~/db/seed/factories/SQMatchFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as Seasons from "~/features/mmr/core/Seasons";
import { FULL_GROUP_SIZE } from "~/features/sendouq/q-constants";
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

describe("PlayerStatRepository.findMapResultsByUserIdAndSeasons", () => {
	beforeEach(async () => {
		await users.create(2);
	});

	test("sums a stage's records over the given seasons", async () => {
		await MapResultFactory.create({
			userId: playerId(),
			season: 1,
			mode: "SZ",
			stageId: 3,
			wins: 2,
			losses: 1,
		});
		await MapResultFactory.create({
			userId: playerId(),
			season: 2,
			mode: "SZ",
			stageId: 3,
			wins: 4,
			losses: 3,
		});

		const results = await PlayerStatRepository.findMapResultsByUserIdAndSeasons(
			{ userId: playerId(), seasons: [1, 2] },
		);

		expect(results).toEqual([{ mode: "SZ", stageId: 3, wins: 6, losses: 4 }]);
	});

	test("leaves out other seasons and other users", async () => {
		await MapResultFactory.create({ userId: playerId(), season: 0 });
		await MapResultFactory.create({ userId: users.id(2), season: 1 });

		const results = await PlayerStatRepository.findMapResultsByUserIdAndSeasons(
			{ userId: playerId(), seasons: [1, 2] },
		);

		expect(results).toEqual([]);
	});
});
