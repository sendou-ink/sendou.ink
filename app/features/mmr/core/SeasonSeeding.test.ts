import { describe, expect, test } from "vitest";
import { MATCHES_COUNT_NEEDED_FOR_LEADERBOARD } from "~/features/leaderboards/leaderboards-constants";
import type { TierName } from "../mmr-constants";
import * as SeasonSeeding from "./SeasonSeeding";

const NTH = 5;
const LAST_SEASON = NTH - 1;
const RANKED = MATCHES_COUNT_NEEDED_FOR_LEADERBOARD;

type HalfTier = `${TierName}${"" | "+"}`;

const player = (
	userId: number,
	{
		mu,
		tier = "IRON",
		matchesCount = RANKED,
	}: { mu: number; tier?: HalfTier; matchesCount?: number },
): SeasonSeeding.SeasonPlayer => ({
	userId,
	mu,
	matchesCount,
	tier: {
		name: tier.replace("+", "") as TierName,
		isPlus: tier.endsWith("+"),
	},
});

/** Last season's ranked players setting the bucket values, user ids from 1000 up. */
const LAST_SEASON_RANKED = [
	player(1000, { mu: 50, tier: "LEVIATHAN+" }),
	player(1001, { mu: 45, tier: "LEVIATHAN" }),
	player(1002, { mu: 30, tier: "GOLD+" }),
	player(1003, { mu: 28, tier: "GOLD" }),
	player(1004, { mu: 25, tier: "SILVER" }),
	player(1005, { mu: 23, tier: "BRONZE" }),
	player(1006, { mu: 20, tier: "IRON+" }),
	player(1007, { mu: 17, tier: "IRON" }),
];

const initialSkills = ({
	seasons,
	plusMembers = [],
}: {
	seasons: Record<number, SeasonSeeding.SeasonPlayer[]>;
	plusMembers?: Array<{ userId: number; plusTier: number }>;
}) => {
	const skills = SeasonSeeding.initialSkills({
		nth: NTH,
		seasons: {
			...seasons,
			[LAST_SEASON]: [...LAST_SEASON_RANKED, ...(seasons[LAST_SEASON] ?? [])],
		},
		plusMembers,
	});

	return new Map(skills.map((skill) => [skill.userId, skill]));
};

const startMuOf = (
	userId: number,
	seasons: Record<number, SeasonSeeding.SeasonPlayer[]>,
	plusMembers?: Array<{ userId: number; plusTier: number }>,
) => initialSkills({ seasons, plusMembers }).get(userId)?.mu;

describe("SeasonSeeding.initialSkills", () => {
	test("starts a bucket at the median mu of last season's ranked players in it", () => {
		const skills = initialSkills({
			seasons: {
				[LAST_SEASON]: [
					player(1, { mu: 29, tier: "GOLD" }),
					player(2, { mu: 35, tier: "GOLD" }),
					// not ranked, so not part of the median
					player(3, { mu: 60, tier: "GOLD", matchesCount: RANKED - 1 }),
				],
			},
		});

		expect(skills.get(1)?.mu).toBe(29);
	});

	test("takes the mean of the two middle players for an even count", () => {
		expect(
			startMuOf(1, {
				[LAST_SEASON]: [player(1, { mu: 40, tier: "GOLD+" })],
			}),
		).toBe(35);
	});

	test.each([
		{ why: "Leviathan+", tier: "LEVIATHAN+", mu: 50 },
		{ why: "Leviathan", tier: "LEVIATHAN", mu: 45 },
		{ why: "Iron+", tier: "IRON+", mu: 20 },
		{ why: "Iron", tier: "IRON", mu: 17 },
	] as const)("every half tier is its own bucket ($why)", ({ tier, mu }) => {
		const userId = LAST_SEASON_RANKED.find(
			(p) => `${p.tier.name}${p.tier.isPlus ? "+" : ""}` === tier,
		)!.userId;

		expect(startMuOf(userId, {})).toBe(mu);
	});

	test("an empty bucket takes the value of the nearest non-empty one", () => {
		// Diamond+ is empty, Leviathan its nearest
		expect(
			startMuOf(1, {
				[LAST_SEASON - 1]: [player(1, { mu: 99, tier: "DIAMOND+" })],
			}),
		).toBe(45);
	});

	test("seeds every player at sigma 6.5", () => {
		expect(initialSkills({ seasons: {} }).get(1000)?.sigma).toBe(6.5);
	});

	test("a player under the ranked set count goes to the bucket nearest their mu", () => {
		expect(
			startMuOf(1, {
				[LAST_SEASON]: [
					player(1, { mu: 27, tier: "IRON", matchesCount: RANKED - 1 }),
				],
			}),
		).toBe(28);
	});

	test("a player who last played in an older season is seeded from it at last season's value", () => {
		expect(
			startMuOf(1, {
				[LAST_SEASON - 2]: [player(1, { mu: 99, tier: "SILVER" })],
			}),
		).toBe(25);
	});

	test("a season with only a 0-set seed row does not count as played", () => {
		expect(
			startMuOf(1, {
				[LAST_SEASON]: [
					player(1, { mu: 50, tier: "LEVIATHAN+", matchesCount: 0 }),
				],
				[LAST_SEASON - 1]: [player(1, { mu: 99, tier: "BRONZE" })],
			}),
		).toBe(23);
	});

	test("a player without a set in any season is not seeded", () => {
		expect(
			startMuOf(1, {
				[LAST_SEASON]: [player(1, { mu: 50, matchesCount: 0 })],
			}),
		).toBeUndefined();
	});

	test.each([
		{ who: "+1 member", plusTier: 1, seasonsBack: 3, mu: 30 },
		{ who: "+2 member", plusTier: 2, seasonsBack: 3, mu: 30 },
		{ who: "+3 member", plusTier: 3, seasonsBack: 2, mu: 30 },
		{ who: "+1 member", plusTier: 1, seasonsBack: 4, mu: 17 },
		{ who: "+2 member", plusTier: 2, seasonsBack: 4, mu: 17 },
		{ who: "+3 member", plusTier: 3, seasonsBack: 3, mu: 17 },
		{ who: "non-plus member", plusTier: undefined, seasonsBack: 2, mu: 17 },
	])(
		"a $who's better half tier $seasonsBack seasons back gives mu $mu",
		({ plusTier, seasonsBack, mu }) => {
			expect(
				startMuOf(
					1,
					{
						[LAST_SEASON]: [player(1, { mu: 17, tier: "IRON" })],
						[NTH - seasonsBack]: [player(1, { mu: 99, tier: "GOLD+" })],
					},
					plusTier ? [{ userId: 1, plusTier }] : [],
				),
			).toBe(mu);
		},
	);

	test("a plus member is not lifted by a season under the ranked set count", () => {
		expect(
			startMuOf(
				1,
				{
					[LAST_SEASON]: [player(1, { mu: 17, tier: "IRON" })],
					[LAST_SEASON - 2]: [
						player(1, { mu: 99, tier: "GOLD+", matchesCount: RANKED - 1 }),
					],
				},
				[{ userId: 1, plusTier: 1 }],
			),
		).toBe(17);
	});

	test("a plus member keeps a better bucket from their last played season", () => {
		expect(
			startMuOf(
				1,
				{
					[LAST_SEASON]: [player(1, { mu: 30, tier: "GOLD+" })],
					[LAST_SEASON - 1]: [player(1, { mu: 99, tier: "IRON" })],
				},
				[{ userId: 1, plusTier: 1 }],
			),
		).toBe(30);
	});

	test("seeds nobody without ranked players last season", () => {
		expect(
			SeasonSeeding.initialSkills({
				nth: NTH,
				seasons: {
					[LAST_SEASON]: [player(1, { mu: 30, matchesCount: RANKED - 1 })],
				},
				plusMembers: [],
			}),
		).toEqual([]);
	});
});
