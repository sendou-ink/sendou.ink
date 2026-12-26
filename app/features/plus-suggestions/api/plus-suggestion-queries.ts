import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import { getUser } from "~/features/auth/core/user.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import {
	nextNonCompletedVoting,
	rangeToMonthYear,
} from "~/features/plus-voting/core";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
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

	const nextVotingRange = nextNonCompletedVoting(new Date());

	if (!nextVotingRange) {
		return {
			tier: shownTier,
			suggestions: [],
			summary: {
				suggestionCountsByTier: ZERO_SUGGESTION_COUNTS,
				suggestedForTiers: [],
				hasSuggested: false,
			},
			userCards: {},
		};
	}

	const user = getUser();
	const monthYear = rangeToMonthYear(nextVotingRange);

	if (user) {
		await resolveNotifications({
			userIds: [user.id],
			type: "PLUS_SUGGESTION_ADDED",
			meta: { tier: shownTier },
		});
	}

	const suggestions = await PlusSuggestionRepository.findAllByMonth({
		...monthYear,
		tier: shownTier,
	});
	const summary = await PlusSuggestionRepository.findMonthSummary({
		...monthYear,
		userId: user?.id ?? null,
	});

	const cardUserIds = R.unique(
		suggestions.flatMap((suggestion) => [
			suggestion.suggested.id,
			...suggestion.entries.map((entry) => entry.author.id),
		]),
	);

	return {
		tier: shownTier,
		suggestions,
		summary,
		...(await UserCardRepository.findAllByUserIds({ userIds: cardUserIds })),
	};
}, "plusSuggestions");

/** The tiers the viewer can suggest a new user to. Redirects to the suggestions when they can't suggest anyone now. */
export const suggestableTiers = query(async () => {
	"use server";

	const user = getUser();

	const nextVotingRange = nextNonCompletedVoting(new Date());
	const hasSuggestedThisMonth =
		user && nextVotingRange
			? (
					await PlusSuggestionRepository.findMonthSummary({
						...rangeToMonthYear(nextVotingRange),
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
