import { describe, expect, test } from "vitest";
import { subsOfResult, teamCustomUrl } from "./team-utils";

describe("teamCustomUrl", () => {
	test.each([
		{ why: "Latin name", name: "Team Olive", expected: "team-olive" },
		{
			why: "Latin part of a mixed name",
			name: "星手裏剣 (Hoshi Shuriken)",
			expected: "hoshi-shuriken",
		},
		{ why: "Japanese name", name: "イカ墨侍", expected: "イカ墨侍" },
		{
			why: "Korean name with spaces",
			name: "오징어 팀",
			expected: "오징어-팀",
		},
		{ why: "full-width Latin name", name: "ＩＫＡ", expected: "ika" },
		{ why: "only symbols", name: "★★★", expected: "" },
	])("$why", ({ name, expected }) => {
		expect(teamCustomUrl(name)).toBe(expected);
	});
});

describe("subsOfResult()", () => {
	test("returns empty array if all participants are current members", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: null,
			},
			{
				userId: 2,
				createdAt: Temporal.Instant.fromEpochMilliseconds(600 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});

	test("returns participant not in members as sub", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 2 }]);
	});

	test("returns participant as sub if they left before result startTime", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: Temporal.Instant.fromEpochMilliseconds(900 * 1000),
			},
			{
				userId: 2,
				createdAt: Temporal.Instant.fromEpochMilliseconds(600 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 1 }]);
	});

	test("does not return participant as sub if they were a member during result", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: Temporal.Instant.fromEpochMilliseconds(2000 * 1000),
			},
			{
				userId: 2,
				createdAt: Temporal.Instant.fromEpochMilliseconds(600 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});

	test("returns multiple subs correctly", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }, { id: 3 }],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: Temporal.Instant.fromEpochMilliseconds(900 * 1000),
			},
			{
				userId: 2,
				createdAt: Temporal.Instant.fromEpochMilliseconds(600 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 1 }, { id: 3 }]);
	});

	test("returns empty array if no participants", () => {
		const result = {
			participants: [],
			startsAt: Temporal.Instant.fromEpochMilliseconds(1000 * 1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: Temporal.Instant.fromEpochMilliseconds(500 * 1000),
				leftAt: null,
			},
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});
});
