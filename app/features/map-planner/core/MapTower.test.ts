import * as v from "valibot";
import { describe, expect, test } from "vitest";
import * as MapProjection from "./MapProjection";
import * as MapTower from "./MapTower";
import * as PlanMap from "./PlanMap";

const mapDataFiles = import.meta.glob<unknown>("../maps/*-TC*.json", {
	eager: true,
	import: "default",
});

function mapOf(key: string) {
	const data = v.parse(
		PlanMap.MAP_DATA_SCHEMA,
		mapDataFiles[`../maps/${key}.json`],
	);
	return { track: MapTower.trackOf(data.tower!), projection: data.projection! };
}

const countsOf = (track: MapTower.Track, team: number) =>
	track.checkpoints
		.filter((checkpoint) => checkpoint.team === team)
		.map(({ countOnArrival, countOnceCleared }) => [
			countOnArrival,
			countOnceCleared,
		]);

describe("MapTower.trackOf", () => {
	// counts of a reference implementation of the game's code: on arrival and once cleared
	test.each([
		{
			key: "0-TC",
			counts: [
				[79, 67],
				[53, 43],
				[12, 6],
			],
		},
		{
			key: "2-TC",
			counts: [
				[73, 61],
				[40, 30],
				[18, 8],
			],
		},
		{
			key: "7-TC",
			counts: [
				[89, 83],
				[65, 51],
				[21, 13],
			],
		},
		{
			key: "11-TC",
			counts: [
				[84, 72],
				[42, 34],
				[12, 6],
			],
		},
		{
			key: "20-TC",
			counts: [
				[88, 73],
				[41, 29],
			],
		},
		{
			key: "24-TC",
			counts: [
				[81, 66],
				[37, 27],
			],
		},
	])(
		"gives $key's checkpoints the game's counts, the same for both teams",
		({ key, counts }) => {
			const { track } = mapOf(key);

			expect(countsOf(track, 0)).toEqual(counts);
			expect(countsOf(track, 1)).toEqual(counts);
		},
	);

	test("names a checkpoint by its team and its place on that team's way", () => {
		const { track } = mapOf("0-TC");

		expect(track.checkpoints.map(({ id }) => id)).toEqual([
			"0-0",
			"0-1",
			"0-2",
			"1-0",
			"1-1",
			"1-2",
		]);
	});

	test("puts team A's checkpoints past the start and team B's before it", () => {
		const { track } = mapOf("0-TC");

		for (const { team, fraction } of track.checkpoints) {
			expect(fraction > track.startFraction).toBe(team === 0);
		}
	});
});

describe("MapTower.positionAt", () => {
	test("is the track's ends at 0 and 1 and where the tower starts in between", () => {
		const { track } = mapOf("0-TC");

		expect(MapTower.positionAt(track, 0)).toEqual(track.points[0]);
		expect(MapTower.positionAt(track, 1)).toEqual(
			track.points[track.points.length - 1],
		);
		expect(MapTower.positionAt(track, track.startFraction)).toEqual([0, 6, 0]);
	});
});

describe("MapTower.fractionNear", () => {
	test.each([0.1, 0.37, 0.5, 0.92])(
		"finds the place %s again from where the map shows it",
		(fraction) => {
			const { track, projection } = mapOf("0-TC");
			const point = MapProjection.toRender(
				projection,
				MapTower.positionAt(track, fraction),
			);

			expect(MapTower.fractionNear(track, projection, point)).toBeCloseTo(
				fraction,
				3,
			);
		},
	);
});

describe("MapTower.countsAt", () => {
	test("is the full count for both teams where the tower starts", () => {
		const { track } = mapOf("0-TC");

		expect(MapTower.countsAt(track, track.startFraction)).toEqual([100, 100]);
	});

	test("counts down for the team pushing only, to nothing at the goal", () => {
		const { track } = mapOf("0-TC");

		expect(MapTower.countsAt(track, 1)).toEqual([0, 100]);
		expect(MapTower.countsAt(track, 0)).toEqual([100, 0]);
	});

	test("is a checkpoint's count on arrival at it, and its cleared count once it is cleared", () => {
		const { track } = mapOf("0-TC");
		const checkpoint = track.checkpoints.find(({ id }) => id === "0-1")!;

		expect(MapTower.countsAt(track, checkpoint.fraction)[0]).toBe(53);
		expect(MapTower.countsAt(track, checkpoint.fraction, ["0-1"])[0]).toBe(43);
	});

	test("takes a checkpoint as cleared once the tower is past it", () => {
		const { track } = mapOf("0-TC");
		const [first, second] = track.checkpoints;
		const justPast = first.fraction + 0.002;

		expect(MapTower.countsAt(track, justPast)[0]).toBe(first.countOnceCleared);
		expect(
			MapTower.countsAt(track, (first.fraction + second.fraction) / 2)[0],
		).toBeLessThan(first.countOnceCleared);
	});

	test("still counts a place stored to three decimals as at its checkpoint", () => {
		const { track } = mapOf("2-TC");
		const checkpoint = track.checkpoints[0];
		const stored = Math.round(checkpoint.fraction * 1000) / 1000;

		expect(MapTower.countsAt(track, stored)[0]).toBe(checkpoint.countOnArrival);
	});
});

describe("MapTower.checkpointsPassed", () => {
	const { track } = mapOf("0-TC");
	const fractionOf = (id: string) =>
		track.checkpoints.find((checkpoint) => checkpoint.id === id)!.fraction;
	const between = (a: number, b: number) => (a + b) / 2;
	const pastFirstOfA = between(fractionOf("0-0"), fractionOf("0-1"));
	const pastFirstOfB = between(fractionOf("1-0"), fractionOf("1-1"));

	test.each([
		{
			why: "pushed from the start past team A's first",
			from: null,
			to: pastFirstOfA,
			passed: ["0-0"],
		},
		{
			why: "pushed on to team A's goal",
			from: pastFirstOfA,
			to: 1,
			passed: ["0-1", "0-2"],
		},
		{
			why: "stopping at a checkpoint",
			from: null,
			to: fractionOf("0-0"),
			passed: [],
		},
		{
			why: "leaving a checkpoint for the goal",
			from: fractionOf("0-0"),
			to: pastFirstOfA,
			passed: ["0-0"],
		},
		{
			why: "coming back over a checkpoint",
			from: pastFirstOfA,
			to: null,
			passed: [],
		},
		{
			why: "moving on past a checkpoint already behind",
			from: pastFirstOfA,
			to: between(pastFirstOfA, fractionOf("0-1")),
			passed: [],
		},
		{
			why: "pushed from the start past team B's first, the other way",
			from: null,
			to: pastFirstOfB,
			passed: ["1-0"],
		},
		{
			why: "pushed from deep in one half deep into the other",
			from: pastFirstOfA,
			to: 0,
			passed: ["1-0", "1-1", "1-2"],
		},
	])("$why", ({ from, to, passed }) => {
		expect(MapTower.checkpointsPassed(track, from, to)).toEqual(passed);
	});
});
