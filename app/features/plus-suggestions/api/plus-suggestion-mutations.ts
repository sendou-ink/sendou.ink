"use server";

import { redirect, reload } from "@solidjs/web";
import * as v from "valibot";
import { notify } from "~/features/notifications/core/notify.server";
import * as plusVotingQueries from "~/features/plus-voting/api/plus-voting-queries";
import {
	isVotingActive,
	nextNonCompletedVoting,
	rangeToMonthYear,
} from "~/features/plus-voting/core";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { invariant } from "~/utils/invariant";
import { badRequestIfFalsy, errorToastIfFalsy } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import * as PlusSuggestionRepository from "../PlusSuggestionRepository.server";
import { PLUS_TIERS } from "../plus-suggestions-constants";
import {
	editSuggestionFormSchema,
	followUpCommentFormSchema,
} from "../plus-suggestions-schemas";
import { newSuggestionFormSchemaServer } from "../plus-suggestions-schemas.server";
import { plusSuggestionPage } from "../plus-suggestions-urls";
import {
	canAddCommentToSuggestionBE,
	canSuggestNewUser,
} from "../plus-suggestions-utils";
import * as queries from "./plus-suggestion-queries";

// not `suggestableTiers`: its page is still shown as a new suggestion lands, and would redirect to the alert of
// someone who can't suggest anymore
const SUGGESTION_KEYS = [
	queries.plusSuggestions.key,
	plusVotingQueries.plusVotingStatus.key,
];

const DELETED_SUGGESTION_KEYS = [
	...SUGGESTION_KEYS,
	queries.suggestableTiers.key,
];

/** Suggests a user to a tier the viewer is in or above, once per voting, and goes to the tier's suggestions. */
export const suggestUser = defineFormMutation(
	newSuggestionFormSchemaServer,
	async (values, { user }) => {
		const tier = PLUS_TIERS.find(
			(t) =>
				(user.plusTier ?? Number.MAX_SAFE_INTEGER) <= t &&
				t === Number(values.tier),
		);
		errorToastIfFalsy(tier, "Invalid tier selected");

		const suggested = badRequestIfFalsy(
			await UserRepository.findLeanById(values.userId),
		);

		const votingMonthYear = nextVotingMonthYear();
		const summary = await PlusSuggestionRepository.findMonthSummary({
			...votingMonthYear,
			userId: user.id,
		});

		errorToastIfFalsy(
			canSuggestNewUser({
				user,
				hasSuggestedThisMonth: summary.hasSuggested,
			}),
			"Can't make a suggestion right now",
		);

		await PlusSuggestionRepository.insert({
			authorId: user.id,
			suggestedId: suggested.id,
			tier,
			text: values.comment,
			...votingMonthYear,
		});

		notify({
			userIds: [suggested.id],
			notification: {
				type: "PLUS_SUGGESTION_ADDED",
				meta: {
					tier,
				},
			},
		});

		return redirect(plusSuggestionPage({ tier }), {
			revalidate: SUGGESTION_KEYS,
		});
	},
);

/** Comments on another member's suggestion and goes to the suggestions of its tier. */
export const commentOnSuggestion = defineFormMutation(
	followUpCommentFormSchema,
	async (values, { user }) => {
		const votingMonthYear = nextVotingMonthYear();

		const suggestions =
			await PlusSuggestionRepository.findAllByMonth(votingMonthYear);

		errorToastIfFalsy(
			canAddCommentToSuggestionBE({
				suggestions,
				user,
				suggested: { id: values.suggestedId },
				targetPlusTier: values.tier,
			}),
			"No permissions to add this comment",
		);

		await PlusSuggestionRepository.insert({
			authorId: user.id,
			suggestedId: values.suggestedId,
			text: values.comment,
			tier: values.tier,
			...votingMonthYear,
		});

		return redirect(plusSuggestionPage({ tier: values.tier }), {
			revalidate: SUGGESTION_KEYS,
		});
	},
);

/** Changes the text of the viewer's own suggestion and goes to the suggestions of its tier. */
export const editSuggestion = defineFormMutation(
	editSuggestionFormSchema,
	async ({ suggestionId, comment }) => {
		const { suggestion, entry } = await findSuggestionEntry(suggestionId);

		requirePermission(entry, "EDIT");

		await PlusSuggestionRepository.updateTextById(suggestionId, comment);

		return redirect(plusSuggestionPage({ tier: suggestion.tier }), {
			revalidate: SUGGESTION_KEYS,
		});
	},
);

/** Deletes a comment or, when it is the suggestion itself, the suggestion with its comments. */
export const deleteSuggestionEntry = defineMutation(
	id,
	async (suggestionId) => {
		const { suggestion, entry } = await findSuggestionEntry(suggestionId);

		requirePermission(entry, "DELETE");

		const hasComments = suggestion.entries.length > 1;

		if (hasComments && suggestion.entries[0].id === suggestionId) {
			// admin only action
			await PlusSuggestionRepository.deleteWithCommentsBySuggestedUserId({
				tier: suggestion.tier,
				userId: suggestion.suggested.id,
				...nextVotingMonthYear(),
			});
		} else {
			await PlusSuggestionRepository.deleteById(suggestionId);
		}

		return reload({ revalidate: DELETED_SUGGESTION_KEYS });
	},
);

/** Deletes the suggestion of the viewer themselves to a tier with its comments, before the voting starts. */
export const deleteSuggestionOfSelf = defineMutation(
	v.picklist(PLUS_TIERS),
	async (tier, { user }) => {
		const votingMonthYear = nextVotingMonthYear();
		invariant(!isVotingActive(), "Voting is active");

		await PlusSuggestionRepository.deleteWithCommentsBySuggestedUserId({
			tier,
			userId: user.id,
			...votingMonthYear,
		});

		return reload({ revalidate: DELETED_SUGGESTION_KEYS });
	},
);

function nextVotingMonthYear() {
	return rangeToMonthYear(
		badRequestIfFalsy(nextNonCompletedVoting(new Date())),
	);
}

async function findSuggestionEntry(suggestionId: number) {
	const suggestions = await PlusSuggestionRepository.findAllByMonth(
		nextVotingMonthYear(),
	);

	const suggestion = suggestions.find((candidate) =>
		candidate.entries.some(({ id: entryId }) => entryId === suggestionId),
	);
	invariant(suggestion);
	const entry = suggestion.entries.find(
		(candidate) => candidate.id === suggestionId,
	);
	invariant(entry);

	return { suggestion, entry };
}
