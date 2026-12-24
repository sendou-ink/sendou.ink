/** Multiplier turning an openskill ordinal into SP. */
export const SP_PER_ORDINAL = 15;

/** SP of an ordinal of 0. */
export const SP_BASE = 1000;

/** SendouQ rating of a player without a skill of the season, below openskill's default (mu 25) as brand-new players are overrated there. */
export const NEW_PLAYER_RATING = { mu: 20, sigma: 25 / 3 } as const;

export const TIERS = [
	{
		name: "LEVIATHAN",
		percentile: 5,
	},
	{
		name: "DIAMOND",
		percentile: 10,
	},
	{
		name: "PLATINUM",
		percentile: 15,
	},
	{
		name: "GOLD",
		percentile: 17.5,
	},
	{
		name: "SILVER",
		percentile: 20,
	},
	{
		name: "BRONZE",
		percentile: 17.5,
	},
	{
		name: "IRON",
		percentile: 15,
	},
] as const;

export const TIERS_BEFORE_LEVIATHAN = [
	{
		name: "DIAMOND",
		percentile: 15,
	},
	{
		name: "PLATINUM",
		percentile: 15,
	},
	{
		name: "GOLD",
		percentile: 17.5,
	},
	{
		name: "SILVER",
		percentile: 20,
	},
	{
		name: "BRONZE",
		percentile: 17.5,
	},
	{
		name: "IRON",
		percentile: 15,
	},
] as const;

export type TierName = (typeof TIERS)[number]["name"];

/** Every step of the tier ladder, best first (Leviathan+, Leviathan, Diamond+ ... Iron). */
export const HALF_TIERS = TIERS.flatMap((tier) =>
	[true, false].map((isPlus) => ({ name: tier.name, isPlus })),
);

/** Tier of an ordinal below every tier threshold. */
export const LOWEST_TIER = { name: "IRON", isPlus: false } as const;

/** `Skill.season` of the dummy skill inserted to close a canceled match without a skill change. */
export const CANCELED_MATCH_SEASON = -1;

export const USER_LEADERBOARD_MIN_ENTRIES_FOR_LEVIATHAN = 200;
