import { afterEach, beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import { callMutationAnswer, readQuery } from "~/utils/Test";
import type { PlusVoteFromFE } from "../core";
import { DANGEROUS_setVotingActiveOverride } from "../core/voting-time";
import { PLUS_DOWNVOTE, PLUS_UPVOTE } from "../plus-voting-constants";
import * as mutations from "./plus-voting-mutations";
import * as queries from "./plus-voting-queries";

const users = UserFactory.pool();
const voterId = () => users.id(1);
const otherMemberIds = () => [users.id(2), users.id(3)];

const submitVotes = (votes: PlusVoteFromFE[]) =>
	callMutationAnswer(() => mutations.submitVotes(votes), {
		user: voterId(),
	}) as Promise<Response>;

const plusVoting = () =>
	readQuery(() => queries.plusVotingStatus(), { user: voterId() });

describe("submitVotes", () => {
	beforeEach(async () => {
		await users.create(3);
		for (const userId of users.ids()) {
			await UserFactory.grant(userId, { plusTier: 1 });
		}
		DANGEROUS_setVotingActiveOverride(true);
	});

	afterEach(() => {
		DANGEROUS_setVotingActiveOverride(false);
	});

	test("a vote on every other member of the tier counts as having voted", async () => {
		expect((await plusVoting()).type).toBe("voting");

		await submitVotes([
			{ votedId: users.id(2), score: PLUS_UPVOTE },
			{ votedId: users.id(3), score: PLUS_DOWNVOTE },
		]);

		expect(await plusVoting()).toMatchObject({ type: "timeInfo", voted: true });
	});

	test("rejects votes missing a member", async () => {
		const response = await submitVotes([
			{ votedId: users.id(2), score: PLUS_UPVOTE },
		]);

		expect(response.status).toBe(400);
		expect((await plusVoting()).type).toBe("voting");
	});

	test("rejects a score other than an upvote or a downvote", async () => {
		const response = await submitVotes(
			otherMemberIds().map((votedId) => ({ votedId, score: 5 })),
		);

		expect(response.status).toBe(400);
		expect((await plusVoting()).type).toBe("voting");
	});

	test("rejects votes while no voting is open", async () => {
		DANGEROUS_setVotingActiveOverride(false);

		const response = await submitVotes(
			otherMemberIds().map((votedId) => ({ votedId, score: PLUS_UPVOTE })),
		);

		expect(response.status).toBe(400);
	});
});
