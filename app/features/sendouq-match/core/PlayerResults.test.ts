import { describe, expect, test } from "vitest";
import type { ModeShort, StageId } from "~/modules/in-game-lists/types";
import * as PlayerResults from "./PlayerResults";

const OWN_TEAM = 100;
const OTHER_TEAM = 200;
const PLAYER = 1;
const OWN_ROSTER = [PLAYER, 2, 3, 4];
const OTHER_ROSTER = [5, 6, 7, 8];
const SUB = 9;

const game = (
	won: boolean,
	{
		own = OWN_ROSTER,
		other = OTHER_ROSTER,
		mode = "SZ",
		stageId = 1,
	}: {
		own?: number[];
		other?: number[];
		mode?: ModeShort;
		stageId?: StageId;
	} = {},
): PlayerResults.PlayedSet["games"][number] => ({
	mode,
	stageId,
	winnerTeamId: won ? OWN_TEAM : OTHER_TEAM,
	participants: [
		...own.map((userId) => ({ userId, teamId: OWN_TEAM })),
		...other.map((userId) => ({ userId, teamId: OTHER_TEAM })),
	],
});

const set = (
	won: boolean,
	games: PlayerResults.PlayedSet["games"],
): PlayerResults.PlayedSet => ({
	winnerTeamId: won ? OWN_TEAM : OTHER_TEAM,
	games,
});

const resultWith = (
	{ mates, enemies }: ReturnType<typeof PlayerResults.summarize>,
	userId: number,
) => [...mates, ...enemies].find((result) => result.otherUserId === userId);

describe("PlayerResults.summarize", () => {
	test("counts maps and sets with mates and against enemies", () => {
		const { sets, mates, enemies } = PlayerResults.summarize(PLAYER, [
			set(true, [game(true), game(false), game(true)]),
			set(false, [game(false), game(false)]),
		]);

		const record = { mapWins: 2, mapLosses: 3, setWins: 1, setLosses: 1 };
		expect(sets).toEqual({ wins: 1, losses: 1 });
		expect(mates).toEqual(
			[2, 3, 4].map((otherUserId) => ({ otherUserId, ...record })),
		);
		expect(enemies).toEqual(
			OTHER_ROSTER.map((otherUserId) => ({ otherUserId, ...record })),
		);
	});

	test("counts the maps the player was on per mode and stage", () => {
		const { maps } = PlayerResults.summarize(PLAYER, [
			set(true, [
				game(true, { mode: "SZ", stageId: 1 }),
				game(true, { mode: "TC", stageId: 1 }),
				game(false, { mode: "SZ", stageId: 1 }),
				game(true, { mode: "SZ", stageId: 1, own: [2, 3, 4, SUB] }),
			]),
			set(false, [game(false, { mode: "SZ", stageId: 1 })]),
		]);

		expect(maps).toEqual([
			{ mode: "SZ", stageId: 1, wins: 1, losses: 2 },
			{ mode: "TC", stageId: 1, wins: 1, losses: 0 },
		]);
	});

	test("counts the same whether or not the games share one participants list", () => {
		const { participants } = game(true);
		const wonGames = [true, false, true, true];

		expect(
			PlayerResults.summarize(PLAYER, [
				set(
					true,
					wonGames.map((won) => ({ ...game(won), participants })),
				),
			]),
		).toEqual(
			PlayerResults.summarize(PLAYER, [
				set(
					true,
					wonGames.map((won) => game(won)),
				),
			]),
		);
	});

	test("counts the set only for the most used roster", () => {
		const results = PlayerResults.summarize(PLAYER, [
			set(true, [
				game(true, { own: [PLAYER, SUB, 3, 4] }),
				game(false),
				game(true),
				game(true),
			]),
		]);

		expect(resultWith(results, SUB)).toMatchObject({ mapWins: 1, setWins: 0 });
		expect(resultWith(results, 2)).toMatchObject({ mapWins: 2, setWins: 1 });
	});

	test("counts the set for the roster used first when tied", () => {
		const results = PlayerResults.summarize(PLAYER, [
			set(true, [game(true), game(true, { own: [PLAYER, SUB, 3, 4] })]),
		]);

		expect(resultWith(results, 2)).toMatchObject({ setWins: 1 });
		expect(resultWith(results, SUB)).toMatchObject({ setWins: 0 });
	});

	test("gives a sub the maps they were on but not the set", () => {
		const { sets, enemies } = PlayerResults.summarize(SUB, [
			set(true, [game(true), game(false, { own: [SUB, 2, 3, 4] }), game(true)]),
		]);

		expect(sets).toEqual({ wins: 0, losses: 0 });
		expect(enemies[0]).toMatchObject({
			mapWins: 0,
			mapLosses: 1,
			setWins: 0,
			setLosses: 0,
		});
	});

	test("keeps results as mates and as enemies of the same player apart", () => {
		const { mates, enemies } = PlayerResults.summarize(PLAYER, [
			set(true, [game(true)]),
			set(false, [
				game(false, { own: [PLAYER, 5, 6, 7], other: [2, 3, 4, 8] }),
			]),
		]);

		expect(mates.find((mate) => mate.otherUserId === 2)).toMatchObject({
			setWins: 1,
			setLosses: 0,
		});
		expect(enemies.find((enemy) => enemy.otherUserId === 2)).toMatchObject({
			setWins: 0,
			setLosses: 1,
		});
	});

	test("lists the most played first", () => {
		const { mates } = PlayerResults.summarize(PLAYER, [
			set(true, [game(true, { own: [PLAYER, 2, 3, 4] })]),
			set(true, [game(true, { own: [PLAYER, SUB, 3, 4] })]),
			set(true, [
				game(true, { own: [PLAYER, SUB, 3, 5], other: [6, 7, 8, 10] }),
			]),
		]);

		expect(mates.map((mate) => mate.otherUserId)).toEqual([3, 4, 9, 2, 5]);
	});
});
