import { query } from "@solidjs/router";
import * as R from "remeda";
import { getUser } from "~/features/auth/core/user.server";
import { isSupporter } from "~/modules/permissions/utils";
import { formatDistanceToNow } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import type { UserWithPlusTier } from "~/utils/kysely.server";
import type { NoArgsQueryData } from "~/utils/types";
import {
	lastCompletedVotingMonth,
	nextNonCompletedVoting,
	votingMonthOf,
} from "../core";
import { isVotingOpen } from "../core/voting-time";
import * as PlusVotingRepository from "../PlusVotingRepository.server";

export type PlusVotingData =
	// next voting date is not in the system
	| {
			type: "noTimeDefinedInfo";
	  }
	// voting is not active OR user is not eligible to vote
	| {
			type: "timeInfo";
			voted?: boolean;
			timeInfo: {
				time: Temporal.Instant;
				timing: "starts" | "ends";
				relativeTime: string;
			};
	  }
	// user can vote
	| {
			type: "voting";
			usersForVoting: PlusVotingRepository.UsersForVoting;
			votingEnds: {
				time: Temporal.Instant;
				relativeTime: string;
			};
	  };

export type PlusVotingResultsData = NoArgsQueryData<typeof plusVotingResults>;

/** What `/plus/voting` shows the viewer: the users they can vote on, or when the voting starts or ends. */
export const plusVotingStatus = query(async (): Promise<PlusVotingData> => {
	"use server";

	const user = getUser();

	const nextVotingRange = nextNonCompletedVoting();

	if (!nextVotingRange) {
		return { type: "noTimeDefinedInfo" };
	}

	if (!isVotingOpen()) {
		return {
			type: "timeInfo",
			timeInfo: {
				relativeTime: relativeTime(nextVotingRange.startsAt),
				time: nextVotingRange.startsAt,
				timing: "starts",
			},
		};
	}

	const usersForVoting = user?.plusTier
		? await PlusVotingRepository.findAllUsersForVoting({
				id: user.id,
				plusTier: user.plusTier,
			})
		: undefined;
	const hasVoted = user
		? await PlusVotingRepository.hasVoted({
				authorId: user.id,
				votingMonth: votingMonthOf(nextVotingRange),
			})
		: false;

	if (!usersForVoting || hasVoted) {
		return {
			type: "timeInfo",
			voted: hasVoted,
			timeInfo: {
				relativeTime: relativeTime(nextVotingRange.endsAt),
				time: nextVotingRange.endsAt,
				timing: "ends",
			},
		};
	}

	return {
		type: "voting",
		usersForVoting,
		votingEnds: {
			time: nextVotingRange.endsAt,
			relativeTime: relativeTime(nextVotingRange.endsAt),
		},
	};
}, "plusVotingStatus");

/** The results of the last voting, the scores left out except for the viewer's own when they may see it. */
export const plusVotingResults = query(async () => {
	"use server";

	const user = getUser();
	const votingMonth = lastCompletedVotingMonth();
	const results = await PlusVotingRepository.findResultsByMonth(votingMonth);

	return {
		results: shownResults(results),
		ownScores: ownScores({ results, user }),
		votingMonth,
	};
}, "plusVotingResults");

// the page's own texts are in English only
function relativeTime(time: Temporal.Instant) {
	return formatDistanceToNow(time, { language: "en", addSuffix: true });
}

function shownResults(results: PlusVotingRepository.ResultsByMonthItem[]) {
	const shownFields = (
		result: PlusVotingRepository.ResultsByMonthItem["passed"][number],
	) => R.pick(result, ["id", "username", "customUrl", "wasSuggested"]);

	return results.map((tier) => ({
		tier: tier.tier,
		passed: tier.passed.map(shownFields),
		failed: tier.failed.map(shownFields),
	}));
}

function ownScores({
	results,
	user,
}: {
	results: PlusVotingRepository.ResultsByMonthItem[];
	user?: Pick<UserWithPlusTier, "id" | "patronTier">;
}) {
	return results
		.flatMap((tier) => [...tier.failed, ...tier.passed])
		.filter((result) => {
			return result.id === user?.id;
		})
		.map((result) => {
			const showScore =
				(result.wasSuggested && !result.passedVoting) || isSupporter(user);

			const resultsOfOwnTierExcludingOwn = () => {
				const ownTierResults = results.find(
					(tier) => tier.tier === result.tier,
				);
				invariant(ownTierResults, "own tier results not found");

				return [...ownTierResults.failed, ...ownTierResults.passed].filter(
					(otherResult) => otherResult.id !== result.id,
				);
			};

			const mappedResult: {
				tier: number;
				score?: number;
				passedVoting: boolean;
				betterThan?: number;
			} = {
				tier: result.tier,
				score: databaseAvgToPercentage(result.score),
				passedVoting: result.passedVoting,
				betterThan: R.round(
					(resultsOfOwnTierExcludingOwn().filter(
						(otherResult) => otherResult.score <= result.score,
					).length /
						resultsOfOwnTierExcludingOwn().length) *
						100,
					2,
				),
			};

			if (!showScore) mappedResult.score = undefined;
			if (!isSupporter(user) || !result.passedVoting) {
				mappedResult.betterThan = undefined;
			}

			return mappedResult;
		});
}

function databaseAvgToPercentage(score: number) {
	const scoreNormalized = score + 1;

	return R.round((scoreNormalized / 2) * 100, 2);
}
