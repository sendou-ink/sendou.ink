import { db } from "~/db/sql";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import {
	lastCompletedVotingMonth,
	votingMonthColumns,
} from "~/features/plus-voting/core/voting-time";
import type { UpsertManyPlusVotesArgs } from "~/features/plus-voting/PlusVotingRepository.server";
import * as PlusVotingRepository from "~/features/plus-voting/PlusVotingRepository.server";
import { PLUS_UPVOTE } from "~/features/plus-voting/plus-voting-constants";
import { defineFactory } from "../core/defineFactory";

type Vote = UpsertManyPlusVotesArgs[number];

const VOTING_ENDED_AGO = { minutes: 5 };

/** `authorId` cast the vote on `votedId`. Defaults to the latest completed voting, which already counts towards tiers. */
export const { create, createMany } = defineFactory({
	defaults: () => ({
		votingMonth: lastCompletedVotingMonth(),
		tier: 1,
		score: PLUS_UPVOTE,
		becomesValidAt: Temporal.Now.instant().subtract(VOTING_ENDED_AGO),
	}),
	insert: async (vote: Vote) => {
		// `upsertMany` replaces every vote the author cast that month, so earlier ones are read back and sent along
		const { month, year } = votingMonthColumns(vote.votingMonth);
		const alreadyCast = await db
			.selectFrom("PlusVote")
			.select(["authorId", "votedId", "tier", "score", "becomesValidAt"])
			.where("authorId", "=", vote.authorId)
			.where("month", "=", month)
			.where("year", "=", year)
			.execute();

		await PlusVotingRepository.upsertMany([
			...alreadyCast.map((cast) => ({
				...cast,
				votingMonth: vote.votingMonth,
			})),
			vote,
		]);

		return vote;
	},
});

/** Recounts the plus tiers from the latest completed voting, as the monthly sync does. */
export async function syncTiers() {
	const tiers = await PlusVotingRepository.findAllPlusTiersFromLatestVoting();
	if (tiers.length === 0) return;

	await AdminRepository.replacePlusTiers(tiers);
}
