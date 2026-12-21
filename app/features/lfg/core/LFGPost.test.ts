import { describe, expect, test } from "vitest";
import { LFG } from "../lfg-constants";
import * as LFGPost from "./LFGPost";

describe("LFGPost.isTeamType", () => {
	test.each([
		{ type: "TEAM_FOR_PLAYER", expected: true },
		{ type: "TEAM_FOR_COACH", expected: true },
		{ type: "TEAM_FOR_SCRIM", expected: true },
		{ type: "PLAYER_FOR_TEAM", expected: false },
		{ type: "PLAYER_FOR_COACH", expected: false },
		{ type: "COACH_FOR_TEAM", expected: false },
	] as const)("$type is $expected", ({ type, expected }) => {
		expect(LFGPost.isTeamType(type)).toBe(expected);
	});
});

describe("LFGPost.shownTeamMemberIds", () => {
	const teamMemberIds = [1, 2, 3, 4];

	test.each([
		{ why: "the author with nobody picked", pickedIds: [], expected: [2] },
		{ why: "the picked in team order", pickedIds: [4, 1], expected: [1, 2, 4] },
		{ why: "non-members dropped", pickedIds: [3, 99], expected: [2, 3] },
	])("$why", ({ pickedIds, expected }) => {
		expect(
			LFGPost.shownTeamMemberIds({ authorId: 2, pickedIds, teamMemberIds }),
		).toEqual(expected);
	});
});

describe("LFGPost.isCoachingOffer", () => {
	test("only a coach looking for a team offers coaching", () => {
		expect(LFG.types.filter(LFGPost.isCoachingOffer)).toEqual([
			"COACH_FOR_TEAM",
		]);
	});
});

describe("LFGPost.availableTypes", () => {
	test("offers every type to a team member without posts", () => {
		expect(
			LFGPost.availableTypes({
				hasTeam: true,
				ownPostTypes: [],
				editedPostType: null,
			}),
		).toEqual(LFG.types);
	});

	test("leaves out the team types without a team", () => {
		expect(
			LFGPost.availableTypes({
				hasTeam: false,
				ownPostTypes: [],
				editedPostType: null,
			}),
		).toEqual(["PLAYER_FOR_TEAM", "PLAYER_FOR_COACH", "COACH_FOR_TEAM"]);
	});

	test("leaves out the types the user already has a post of", () => {
		expect(
			LFGPost.availableTypes({
				hasTeam: false,
				ownPostTypes: ["PLAYER_FOR_TEAM", "COACH_FOR_TEAM"],
				editedPostType: null,
			}),
		).toEqual(["PLAYER_FOR_COACH"]);
	});

	test("keeps the type of the post being edited", () => {
		expect(
			LFGPost.availableTypes({
				hasTeam: false,
				ownPostTypes: ["PLAYER_FOR_TEAM", "COACH_FOR_TEAM"],
				editedPostType: "PLAYER_FOR_TEAM",
			}),
		).toEqual(["PLAYER_FOR_TEAM", "PLAYER_FOR_COACH"]);
	});

	test("offers nothing once the user has a post of every type", () => {
		expect(
			LFGPost.availableTypes({
				hasTeam: true,
				ownPostTypes: [...LFG.types],
				editedPostType: null,
			}),
		).toEqual([]);
	});
});

describe("LFGPost.plusTierVisibility", () => {
	test.each([
		{
			why: "own tier",
			requested: 2,
			authorPlusTier: 2,
			type: "PLAYER_FOR_TEAM",
			expected: 2,
		},
		{
			why: "lower tier",
			requested: 3,
			authorPlusTier: 1,
			type: "TEAM_FOR_SCRIM",
			expected: 3,
		},
		{
			why: "better tier lowered to own",
			requested: 1,
			authorPlusTier: 2,
			type: "PLAYER_FOR_TEAM",
			expected: 2,
		},
		{
			why: "nothing requested",
			requested: null,
			authorPlusTier: 1,
			type: "PLAYER_FOR_TEAM",
			expected: null,
		},
		{
			why: "author not a plus member",
			requested: 1,
			authorPlusTier: null,
			type: "PLAYER_FOR_TEAM",
			expected: null,
		},
		{
			why: "coaching offer",
			requested: 1,
			authorPlusTier: 1,
			type: "COACH_FOR_TEAM",
			expected: null,
		},
	] as const)("$why", ({ why: _why, expected, ...args }) => {
		expect(LFGPost.plusTierVisibility(args)).toBe(expected);
	});
});

describe("LFGPost.needsBump", () => {
	const now = new Date("2026-06-30T12:00:00Z");
	const daysAgo = (days: number) =>
		new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

	test.each([
		{ why: "just bumped", updatedAt: daysAgo(0), expected: false },
		{ why: "over a week left", updatedAt: daysAgo(22), expected: false },
		{ why: "a week left", updatedAt: daysAgo(23), expected: true },
		{ why: "expired", updatedAt: daysAgo(40), expected: true },
	])("$why", ({ updatedAt, expected }) => {
		expect(LFGPost.needsBump(updatedAt, now)).toBe(expected);
	});
});

describe("LFGPost.isExpired", () => {
	const now = new Date("2026-06-30T12:00:00Z");
	const daysAgo = (days: number) =>
		new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

	test.each([
		{ why: "a day left", updatedAt: daysAgo(29), expected: false },
		{ why: "freshness just ran out", updatedAt: daysAgo(30), expected: true },
		{ why: "long expired", updatedAt: daysAgo(40), expected: true },
	])("$why", ({ updatedAt, expected }) => {
		expect(LFGPost.isExpired(updatedAt, now)).toBe(expected);
	});
});

describe("LFGPost.isInTierRange", () => {
	test.each([
		{
			why: "min tier, a better tier",
			participantTiers: ["DIAMOND"],
			range: { minTier: "GOLD", maxTier: null },
			expected: true,
		},
		{
			why: "min tier, the same tier",
			participantTiers: ["GOLD"],
			range: { minTier: "GOLD", maxTier: null },
			expected: true,
		},
		{
			why: "min tier, a worse tier",
			participantTiers: ["IRON"],
			range: { minTier: "GOLD", maxTier: null },
			expected: false,
		},
		{
			why: "max tier, a worse tier",
			participantTiers: ["IRON"],
			range: { minTier: null, maxTier: "GOLD" },
			expected: true,
		},
		{
			why: "max tier, a better tier",
			participantTiers: ["DIAMOND"],
			range: { minTier: null, maxTier: "GOLD" },
			expected: false,
		},
		{
			why: "both, a tier within",
			participantTiers: ["GOLD"],
			range: { minTier: "SILVER", maxTier: "PLATINUM" },
			expected: true,
		},
		{
			why: "both, one tier above and another below",
			participantTiers: ["DIAMOND", "IRON"],
			range: { minTier: "SILVER", maxTier: "PLATINUM" },
			expected: true,
		},
		{
			why: "both, every tier above",
			participantTiers: ["DIAMOND", "LEVIATHAN"],
			range: { minTier: "SILVER", maxTier: "PLATINUM" },
			expected: false,
		},
		{
			why: "no tiers",
			participantTiers: [],
			range: { minTier: null, maxTier: "GOLD" },
			expected: false,
		},
	] as const)("$why", ({ participantTiers, range, expected }) => {
		expect(
			LFGPost.isInTierRange(
				{ type: "TEAM_FOR_PLAYER", participantTiers: [...participantTiers] },
				range,
			),
		).toBe(expected);
	});

	test("never matches a coaching offer", () => {
		expect(
			LFGPost.isInTierRange(
				{ type: "COACH_FOR_TEAM", participantTiers: ["GOLD"] },
				{ minTier: "IRON", maxTier: "LEVIATHAN" },
			),
		).toBe(false);
	});
});
