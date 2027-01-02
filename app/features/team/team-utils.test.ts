import { describe, expect, test } from "vitest";
import { databaseTimestampToInstant } from "~/utils/dates";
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
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{ userId: 1, createdAt: databaseTimestampToInstant(500), leftAt: null },
			{ userId: 2, createdAt: databaseTimestampToInstant(600), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});

	test("returns participant not in members as sub", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{ userId: 1, createdAt: databaseTimestampToInstant(500), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 2 }]);
	});

	test("returns participant as sub if they left before result startTime", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: databaseTimestampToInstant(500),
				leftAt: databaseTimestampToInstant(900),
			},
			{ userId: 2, createdAt: databaseTimestampToInstant(600), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 1 }]);
	});

	test("does not return participant as sub if they were a member during result", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }],
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: databaseTimestampToInstant(500),
				leftAt: databaseTimestampToInstant(2000),
			},
			{ userId: 2, createdAt: databaseTimestampToInstant(600), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});

	test("returns multiple subs correctly", () => {
		const result = {
			participants: [{ id: 1 }, { id: 2 }, { id: 3 }],
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{
				userId: 1,
				createdAt: databaseTimestampToInstant(500),
				leftAt: databaseTimestampToInstant(900),
			},
			{ userId: 2, createdAt: databaseTimestampToInstant(600), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([{ id: 1 }, { id: 3 }]);
	});

	test("returns empty array if no participants", () => {
		const result = {
			participants: [],
			startsAt: databaseTimestampToInstant(1000),
		};
		const members = [
			{ userId: 1, createdAt: databaseTimestampToInstant(500), leftAt: null },
		];
		const subs = subsOfResult(result, members);
		expect(subs).toEqual([]);
	});
});
