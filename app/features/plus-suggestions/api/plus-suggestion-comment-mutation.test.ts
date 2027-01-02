import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as PlusSuggestionFactory from "~/db/seed/factories/PlusSuggestionFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	nextNonCompletedVoting,
	votingMonthOf,
} from "~/features/plus-voting/core";
import { invariant } from "~/utils/invariant";
import { assertResponseErrored, callMutationAnswer } from "~/utils/Test";
import * as PlusSuggestionRepository from "../PlusSuggestionRepository.server";
import * as mutations from "./plus-suggestion-mutations";

// commenting is impossible once no voting is scheduled
const BETWEEN_VOTINGS = Temporal.Instant.from("2026-12-10T12:00:00Z");

const SUGGESTION_TIER = 1;
const NO_PERMISSIONS = "No permissions to add this comment";

const users = UserFactory.pool();
const suggesterId = () => users.id(1);
const plusOneMemberId = () => users.id(2);
const plusTwoMemberId = () => users.id(3);
const nonMemberId = () => users.id(4);
const candidateId = () => users.id(5);
const neverSuggestedId = () => users.id(6);

describe("commentOnSuggestion", () => {
	const comment = (actorId: number | undefined, suggestedId = candidateId()) =>
		callMutationAnswer(
			() =>
				mutations.commentOnSuggestion({
					tier: SUGGESTION_TIER,
					suggestedId,
					comment: "Agreed",
				}),
			{ user: actorId },
		) as Promise<Response>;

	const suggestionsNow = async () => {
		const voting = nextNonCompletedVoting();
		invariant(voting, "No upcoming voting");

		const suggestions = await PlusSuggestionRepository.findAllByMonth({
			votingMonth: votingMonthOf(voting),
		});

		return suggestions.map((suggestion) => ({
			suggestedId: suggestion.suggested.id,
			authorIds: suggestion.entries.map((entry) => entry.author.id),
		}));
	};

	const untouchedSuggestion = () => [
		{ suggestedId: candidateId(), authorIds: [suggesterId()] },
	];

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(BETWEEN_VOTINGS.epochMilliseconds);

		await UserFactory.createAdmin();
		await users.create(6);
		await UserFactory.grant(suggesterId(), { plusTier: 1 });
		await UserFactory.grant(plusOneMemberId(), { plusTier: 1 });
		await UserFactory.grant(plusTwoMemberId(), { plusTier: 2 });

		await PlusSuggestionFactory.create({
			authorId: suggesterId(),
			suggestedId: candidateId(),
			tier: SUGGESTION_TIER,
		});
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("a +1 member comments on a +1 suggestion", async () => {
		const response = await comment(plusOneMemberId());

		expect(response.status).toBe(302);
		expect(await suggestionsNow()).toEqual([
			{
				suggestedId: candidateId(),
				authorIds: [suggesterId(), plusOneMemberId()],
			},
		]);
	});

	test.each([
		{ why: "a user without a plus tier", actor: nonMemberId },
		{ why: "a +2 member", actor: plusTwoMemberId },
		{ why: "the member who made the suggestion", actor: suggesterId },
	])("rejects $why commenting on a +1 suggestion", async ({ actor }) => {
		const response = await comment(actor());

		assertResponseErrored(response, NO_PERMISSIONS);
		expect(await suggestionsNow()).toEqual(untouchedSuggestion());
	});

	test("rejects a comment on a user nobody has suggested", async () => {
		const response = await comment(plusOneMemberId(), neverSuggestedId());

		assertResponseErrored(response, NO_PERMISSIONS);
		expect(await suggestionsNow()).toEqual(untouchedSuggestion());
	});

	test("rejects a logged-out visitor", async () => {
		const response = await comment(undefined);

		expect(response.status).toBe(401);

		expect(await suggestionsNow()).toEqual(untouchedSuggestion());
	});
});
