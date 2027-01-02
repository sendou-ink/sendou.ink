import { query } from "@solidjs/router";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import {
	nextNonCompletedVoting,
	votingMonthOf,
} from "~/features/plus-voting/core";
import { redirect } from "~/utils/http";
import { notFound } from "~/utils/http-errors.server";
import * as PlusSuggestionRepository from "../PlusSuggestionRepository.server";
import {
	PLUS_TIERS,
	ZERO_SUGGESTION_COUNTS,
} from "../plus-suggestions-constants";
import {
	PLUS_TIER_PARAMS,
	type PlusTierParam,
} from "../plus-suggestions-search-params";
import { plusSuggestionPage } from "../plus-suggestions-urls";
import { canSuggestNewUser } from "../plus-suggestions-utils";

/** The suggestions of a tier for the next voting, with a summary of those of every tier. */
export const plusSuggestions = query(async (tier: PlusTierParam) => {
	"use server";

	const parsedTier = v.safeParse(v.picklist(PLUS_TIER_PARAMS), tier);
	if (!parsedTier.success) notFound();
	const shownTier = Number(parsedTier.output);

	const nextVotingRange = nextNonCompletedVoting();

	if (!nextVotingRange) {
		return {
			tier: shownTier,
			suggestions: [],
			summary: {
				suggestionCountsByTier: ZERO_SUGGESTION_COUNTS,
				suggestedForTiers: [],
				hasSuggested: false,
			},
		};
	}

	const user = getUser();
	const votingMonth = votingMonthOf(nextVotingRange);

	if (user) {
		await resolveNotifications({
			userIds: [user.id],
			type: "PLUS_SUGGESTION_ADDED",
			meta: { tier: shownTier },
		});
	}

	const suggestions = await PlusSuggestionRepository.findAllByMonth({
		votingMonth,
		tier: shownTier,
	});
	const summary = await PlusSuggestionRepository.findMonthSummary({
		votingMonth,
		userId: user?.id ?? null,
	});

	return {
		tier: shownTier,
		suggestions,
		summary,
	};
}, "plusSuggestions");

/** The tiers the viewer can suggest a new user to. Redirects to the suggestions when they can't suggest anyone now. */
export const suggestableTiers = query(async () => {
	"use server";

	const user = getUser();

	const nextVotingRange = nextNonCompletedVoting();
	const hasSuggestedThisMonth =
		user && nextVotingRange
			? (
					await PlusSuggestionRepository.findMonthSummary({
						votingMonth: votingMonthOf(nextVotingRange),
						userId: user.id,
					})
				).hasSuggested
			: false;

	if (!canSuggestNewUser({ user, hasSuggestedThisMonth })) {
		throw redirect(plusSuggestionPage({ showAlert: true }));
	}

	return PLUS_TIERS.filter(
		(tier) => tier >= (user?.plusTier ?? Number.POSITIVE_INFINITY),
	);
}, "suggestableTiers");
