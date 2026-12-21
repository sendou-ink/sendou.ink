/**
 * Plus voting outcome rules: who passed each tier's voting and which plus tier
 * every voted user ends up with afterwards.
 */
import * as R from "remeda";
import { PLUS_VOTING_CRITERIA } from "../plus-voting-constants";

interface RawVotingResult {
	votedId: number;
	tier: number;
	score: number;
	wasSuggested: number;
}

type VotingResultWithPassed = RawVotingResult & { passedVoting: boolean };

/**
 * Marks every voting result with whether it passed its tier's voting. Results
 * keep their input order and any extra fields.
 */
export function computePassedVoting<T extends RawVotingResult>(
	results: T[],
): Array<T & { passedVoting: boolean }> {
	const passers = new Set(
		Object.values(R.groupBy(results, (r) => r.tier)).flatMap((tierResults) =>
			passersOfTier(tierResults),
		),
	);

	return results.map((r) => ({ ...r, passedVoting: passers.has(r) }));
}

/**
 * Resolves the plus tier each voted user has after the voting, leaving out
 * users who drop out of the plus server entirely.
 */
export function computeFreshPlusTiers(
	results: VotingResultWithPassed[],
): { userId: number; plusTier: number }[] {
	const byUser = R.groupBy(results, (r) => r.votedId);

	const output: { userId: number; plusTier: number }[] = [];

	for (const [userIdStr, userResults] of Object.entries(byUser)) {
		const effectiveTiers: number[] = [];

		for (const r of userResults) {
			if (r.passedVoting) {
				effectiveTiers.push(r.tier);
			} else if (!r.wasSuggested && r.tier !== 3) {
				effectiveTiers.push(r.tier + 1);
			}
		}

		if (effectiveTiers.length === 0) continue;

		output.push({
			userId: Number(userIdStr),
			plusTier: Math.min(...effectiveTiers),
		});
	}

	return output;
}

function passersOfTier<T extends RawVotingResult>(tierResults: T[]) {
	const tier = tierResults[0].tier as keyof typeof PLUS_VOTING_CRITERIA;
	const criteria = PLUS_VOTING_CRITERIA[tier];

	const passAvg = percentageToDbAvg(criteria.passPercentage);
	const failAvg = percentageToDbAvg(criteria.failPercentage);

	const autoPassers = tierResults.filter((r) => r.score >= passAvg);
	const middleZone = tierResults
		.filter((r) => r.score > failAvg && r.score < passAvg)
		.sort((a, b) => b.score - a.score);

	const remainingSlots = Math.max(0, criteria.quota - autoPassers.length);
	const lastPassingScore = middleZone[remainingSlots - 1]?.score;

	return [
		...autoPassers,
		...middleZone.filter(
			(r, i) => i < remainingSlots || r.score === lastPassingScore,
		),
	];
}

function percentageToDbAvg(percentage: number) {
	return (2 * percentage - 100) / 100;
}
