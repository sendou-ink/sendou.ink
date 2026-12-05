/**
 * How worth putting on stream a match looks before it is played, rated 1–5 twice: closeness (how even the two teams
 * are, from their seeding skill) and seed quality (how high the two teams are seeded in their field).
 */

/**
 * Steepness of the logistic curve giving the favourite's chance to win a set from the teams' average seeding skill
 * ordinal gap. Fitted to the online best of 3 sets of 2026, where the favourite won 53% at a gap of 1, 73% at 5, 85% at
 * 9 and 97% at 15 (the curve gives 55%, 73%, 86% and 95%).
 */
const WINRATE_STEEPNESS = 0.2;

/** The curve only approaches 1: no favourite is shown as certain to win. */
const MAX_FAVOURITE_WINRATE = 0.99;

/** Highest favourite winrate of each closeness rating from 5 down to 2, anything above is 1. */
const CLOSENESS_MAX_WINRATES = [0.57, 0.65, 0.75, 0.85] as const;

/**
 * Highest share of the field seeded above the teams of each seed quality rating from 5 down to 2, anything above
 * is 1.
 */
const SEED_QUALITY_MAX_FIELD_SHARES = [1 / 16, 1 / 8, 1 / 4, 1 / 2] as const;

export type Rating = 1 | 2 | 3 | 4 | 5;

export interface Closeness {
	rating: Rating;
	/** The team expected to win, by its index in the pair. With equal seeding skill the first. */
	favouriteIdx: 0 | 1;
	/** Chance of the favourite to win the set, from 0.5 to 0.99. */
	favouriteWinrate: number;
}

/**
 * Closeness of a match from its teams' average seeding skill ordinals: 5 for a coin flip, 1 for a one-sided match.
 * `null` when a team has no seeding skill.
 */
export function closeness(
	ordinals: [number | null, number | null],
): Closeness | null {
	const [teamOneOrdinal, teamTwoOrdinal] = ordinals;
	if (teamOneOrdinal === null || teamTwoOrdinal === null) return null;

	const gap = Math.abs(teamOneOrdinal - teamTwoOrdinal);
	const favouriteWinrate = Math.min(
		1 / (1 + Math.exp(-WINRATE_STEEPNESS * gap)),
		MAX_FAVOURITE_WINRATE,
	);

	return {
		rating: ratingFromBands(favouriteWinrate, CLOSENESS_MAX_WINRATES),
		favouriteIdx: teamTwoOrdinal > teamOneOrdinal ? 1 : 0,
		favouriteWinrate,
	};
}

/**
 * Seed quality of a match from its teams' seeds: the mean share of their field (the teams of their starting bracket,
 * `fieldSize` of them) seeded above each team. 5 within the top 1/16 of the field, then 1/8, 1/4 and 1/2, else 1. The
 * two top seeds of a field always rate 5, however small it is, so a final between them rates 5 at an event of 4 teams
 * as well as at one of 200.
 */
export function seedQuality(teams: [SeededTeam, SeededTeam]): Rating {
	const mean = (values: [number, number]) => (values[0] + values[1]) / 2;
	const fieldSizeOf = (team: SeededTeam) => Math.max(team.fieldSize, 1);
	const meanShareAbove = mean([
		(teams[0].seed - 1) / fieldSizeOf(teams[0]),
		(teams[1].seed - 1) / fieldSizeOf(teams[1]),
	]);
	const topSeedsMeanShareAbove = mean([
		0.5 / fieldSizeOf(teams[0]),
		0.5 / fieldSizeOf(teams[1]),
	]);
	const [topBand, ...lowerBands] = SEED_QUALITY_MAX_FIELD_SHARES;

	return ratingFromBands(meanShareAbove, [
		Math.max(topBand, topSeedsMeanShareAbove),
		...lowerBands,
	]);
}

interface SeededTeam {
	/** 1 for the top seed. */
	seed: number;
	/** Teams in the field the seed is counted in. */
	fieldSize: number;
}

function ratingFromBands(
	value: number,
	maxValues: readonly [number, number, number, number],
): Rating {
	const bandIdx = maxValues.findIndex((maxValue) => value <= maxValue);
	if (bandIdx === -1) return 1;

	return (5 - bandIdx) as Rating;
}
