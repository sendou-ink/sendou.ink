import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import * as PlusSuggestionFactory from "~/db/seed/factories/PlusSuggestionFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import {
	nextNonCompletedVoting,
	rangeToMonthYear,
} from "~/features/plus-voting/core";
import { invariant } from "~/utils/invariant";
import { assertResponseErrored, wrappedAction } from "~/utils/Test";
import * as PlusSuggestionRepository from "../PlusSuggestionRepository.server";
import type { newSuggestionFormSchema } from "../plus-suggestions-schemas";
import { action } from "./plus.suggestions.new.server";

const newSuggestionAction = wrappedAction<typeof newSuggestionFormSchema>({
	action,
	isJsonSubmission: true,
});

// suggesting is locked during a voting and impossible once no voting is scheduled
const BETWEEN_VOTINGS = new Date("2026-12-10T12:00:00Z");

const UNAUTHORIZED = "Response thrown with status code: 401";

const users = UserFactory.pool();
const plusOneMemberId = () => users.id(1);
const plusTwoMemberId = () => users.id(2);
const nonMemberId = () => users.id(3);
const candidateId = () => users.id(4);
const otherCandidateId = () => users.id(5);

describe("action", () => {
	const suggest = (actorId: number | undefined, tier: number) =>
		newSuggestionAction(
			{ tier: String(tier), userId: candidateId(), comment: "Great player" },
			{ user: actorId },
		);

	const suggestionsNow = async () => {
		const voting = nextNonCompletedVoting(new Date());
		invariant(voting, "No upcoming voting");

		const suggestions = await PlusSuggestionRepository.findAllByMonth(
			rangeToMonthYear(voting),
		);

		return suggestions.map((suggestion) => ({
			tier: suggestion.tier,
			suggestedId: suggestion.suggested.id,
			authorIds: suggestion.entries.map((entry) => entry.author.id),
		}));
	};

	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(BETWEEN_VOTINGS);

		await UserFactory.createAdmin();
		await users.create(5);
		await UserFactory.grant(plusOneMemberId(), { plusTier: 1 });
		await UserFactory.grant(plusTwoMemberId(), { plusTier: 2 });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	test("a +1 member suggests a user to +1", async () => {
		const response = await suggest(plusOneMemberId(), 1);

		expect(response.status).toBe(302);
		expect(await suggestionsNow()).toEqual([
			{ tier: 1, suggestedId: candidateId(), authorIds: [plusOneMemberId()] },
		]);
	});

	test.each([
		{ why: "a user without a plus tier", actor: nonMemberId, tier: 3 },
		{ why: "a +2 member suggesting to +1", actor: plusTwoMemberId, tier: 1 },
	])("rejects $why", async ({ actor, tier }) => {
		const response = await suggest(actor(), tier);

		assertResponseErrored(response as Response, "Invalid tier selected");
		expect(await suggestionsNow()).toEqual([]);
	});

	test("rejects a second suggestion from the same member for the voting", async () => {
		await PlusSuggestionFactory.create({
			authorId: plusOneMemberId(),
			suggestedId: otherCandidateId(),
			tier: 1,
		});

		const response = await suggest(plusOneMemberId(), 1);

		assertResponseErrored(
			response as Response,
			"Can't make a suggestion right now",
		);
		expect(await suggestionsNow()).toHaveLength(1);
	});

	test("rejects a logged-out visitor", async () => {
		await expect(suggest(undefined, 1)).rejects.toThrow(UNAUTHORIZED);

		expect(await suggestionsNow()).toEqual([]);
	});
});
