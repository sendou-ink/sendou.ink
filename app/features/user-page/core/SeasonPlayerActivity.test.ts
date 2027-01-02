import { describe, expect, test } from "vitest";
import * as SeasonPlayerActivity from "./SeasonPlayerActivity";

const FIRST_WEEK = Temporal.Instant.from("2026-06-01T00:00:00Z");

const playedAt = ({ week, day = 2 }: { week: number; day?: number }) =>
	FIRST_WEEK.add({ hours: (week * 7 + day) * 24 });

describe("SeasonPlayerActivity.summarize", () => {
	test("spans the weeks from the first set to the last, including the empty ones", () => {
		const { weeks } = SeasonPlayerActivity.summarize([
			{ otherUserId: 1, type: "MATE", playedAt: playedAt({ week: 0 }) },
			{ otherUserId: 2, type: "ENEMY", playedAt: playedAt({ week: 2 }) },
		]);

		expect(weeks).toEqual(
			[0, 1, 2].map(
				(week) => FIRST_WEEK.add({ hours: week * 7 * 24 }).epochMilliseconds,
			),
		);
	});

	test("returns no weeks when there are no sets", () => {
		expect(SeasonPlayerActivity.summarize([]).weeks).toEqual([]);
	});

	test("counts sets per week of each player, weeks ascending", () => {
		const { players } = SeasonPlayerActivity.summarize([
			{ otherUserId: 1, type: "MATE", playedAt: playedAt({ week: 2 }) },
			{ otherUserId: 1, type: "MATE", playedAt: playedAt({ week: 0 }) },
			{ otherUserId: 1, type: "MATE", playedAt: playedAt({ week: 2, day: 5 }) },
		]);

		expect(players.MATE.get(1)).toEqual([
			[0, 1],
			[2, 2],
		]);
	});

	test("keeps the same player as a mate and as an enemy apart", () => {
		const { players } = SeasonPlayerActivity.summarize([
			{ otherUserId: 1, type: "MATE", playedAt: playedAt({ week: 0 }) },
			{ otherUserId: 1, type: "ENEMY", playedAt: playedAt({ week: 1 }) },
		]);

		expect(players.MATE.get(1)).toEqual([[0, 1]]);
		expect(players.ENEMY.get(1)).toEqual([[1, 1]]);
	});
});

describe("SeasonPlayerActivity.weeklyPoints", () => {
	test("fills the weeks without sets with zero", () => {
		const weeks = [0, 1, 2].map(
			(week) => FIRST_WEEK.add({ hours: week * 7 * 24 }).epochMilliseconds,
		);

		expect(
			SeasonPlayerActivity.weeklyPoints({ weeks, setsPerWeek: [[1, 3]] }),
		).toEqual([
			{ x: weeks[0], y: 0 },
			{ x: weeks[1], y: 3 },
			{ x: weeks[2], y: 0 },
		]);
	});
});
