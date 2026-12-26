"use server";

import { reload } from "@solidjs/web";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { defineMutation } from "~/form/mutation.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import { badRequest, badRequestIfFalsy } from "~/utils/http-errors.server";
import { invariant } from "~/utils/invariant";
import type { PlusVoteFromFE } from "../core";
import { nextNonCompletedVoting, rangeToMonthYear } from "../core";
import { isVotingOpen } from "../core/voting-time";
import * as PlusVotingRepository from "../PlusVotingRepository.server";
import { PLUS_UPVOTE } from "../plus-voting-constants";
import { votesSchema } from "../plus-voting-schemas";
import * as queries from "./plus-voting-queries";

/** Saves the votes of a plus server member in the ongoing voting, one for every other user of their tier's voting. */
export const submitVotes = defineMutation(
	votesSchema,
	async (votes, { user }) => {
		if (!isVotingOpen()) {
			badRequest();
		}

		invariant(user.plusTier, "User should have plusTier");
		const tier = user.plusTier;

		const usersForVoting = await PlusVotingRepository.findAllUsersForVoting({
			id: user.id,
			plusTier: tier,
		});

		// resilience against a bug listing a user twice or one who should not be included
		const seen = new Set<number>();
		const filteredVotes = votes.filter((vote) => {
			if (seen.has(vote.votedId)) {
				return false;
			}
			seen.add(vote.votedId);
			return usersForVoting.some((u) => u.user.id === vote.votedId);
		});

		validateVotes({ votes: filteredVotes, usersForVoting });

		// freebie +1 for yourself if you vote
		const votesForDb = [...filteredVotes].concat({
			votedId: user.id,
			score: PLUS_UPVOTE,
		});

		const votingRange = badRequestIfFalsy(nextNonCompletedVoting(new Date()));
		const { month, year } = rangeToMonthYear(votingRange);
		await PlusVotingRepository.upsertMany(
			votesForDb.map((vote) => ({
				...vote,
				authorId: user.id,
				month,
				year,
				tier,
				becomesValidAt: dateToDatabaseTimestamp(votingRange.endDate),
			})),
		);

		await resolveNotifications({
			userIds: [user.id],
			type: "PLUS_VOTING_STARTED",
		});

		return reload({ revalidate: [queries.plusVotingStatus.key] });
	},
);

function validateVotes({
	votes,
	usersForVoting,
}: {
	votes: PlusVoteFromFE[];
	usersForVoting?: PlusVotingRepository.UsersForVoting;
}) {
	if (!usersForVoting) badRequest();

	// converting it to set also handles the check for duplicate ids
	const votedUserIds = new Set(votes.map((v) => v.votedId));

	if (votedUserIds.size !== usersForVoting.length) {
		badRequest();
	}

	for (const { user } of usersForVoting) {
		if (!votedUserIds.has(user.id)) {
			badRequest();
		}
	}
}
