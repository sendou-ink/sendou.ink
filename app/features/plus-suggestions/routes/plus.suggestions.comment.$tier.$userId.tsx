import type { RouteProps } from "@solidjs/router";
import { createMemo, Match, Switch } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { Redirect } from "~/components/Redirect";
import { useUser } from "~/features/auth/core/user";
import {
	plusSuggestionCommentPage,
	plusSuggestionPage,
} from "~/features/plus-suggestions/plus-suggestions-urls";
import { SendouForm } from "~/form/SendouForm";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import * as mutations from "../api/plus-suggestion-mutations";
import * as queries from "../api/plus-suggestion-queries";
import { isPlusTier } from "../plus-suggestions-constants";
import { followUpCommentFormSchema } from "../plus-suggestions-schemas";
import { plusSuggestionsSearchParams } from "../plus-suggestions-search-params";
import { canAddCommentToSuggestionFE } from "../plus-suggestions-utils";

export default function PlusCommentModalPage(
	props: RouteProps<"/plus/suggestions/comment/:tier/:userId">,
) {
	const user = useUser();
	const searchParams = useLocationSearchParams(plusSuggestionsSearchParams);
	const data = createMemo(() => queries.plusSuggestions(searchParams().tier));

	const targetUserId = () => Number(props.params.userId);
	const tierSuggestedTo = () => Number(props.params.tier);

	const userBeingCommented = () =>
		data().suggestions.find(
			(suggestion) => suggestion.suggested.id === targetUserId(),
		);

	const canComment = () => {
		const tier = tierSuggestedTo();

		return (
			Boolean(userBeingCommented()) &&
			isPlusTier(tier) &&
			canAddCommentToSuggestionFE({
				user: user(),
				suggestions: data().suggestions,
				suggested: { id: targetUserId() },
				targetPlusTier: tier,
			})
		);
	};

	return (
		<Switch>
			<Match when={!isPlusTier(tierSuggestedTo())}>
				<Redirect to={plusSuggestionPage()} />
			</Match>
			{/* the suggestions are read one tier at a time, so a link missing the tier param (an old bookmark) is redirected */}
			<Match when={data().tier !== tierSuggestedTo()}>
				<Redirect
					to={plusSuggestionCommentPage({
						tier: tierSuggestedTo(),
						userId: targetUserId(),
					})}
				/>
			</Match>
			<Match when={!canComment()}>
				<Redirect to={plusSuggestionPage({ tier: tierSuggestedTo() })} />
			</Match>
			<Match when={userBeingCommented()}>
				{(commented) => (
					<SendouDialog
						heading={`${commented().suggested.username}'s +${tierSuggestedTo()} suggestion`}
						onCloseTo={plusSuggestionPage({ tier: tierSuggestedTo() })}
					>
						<SendouForm
							schema={followUpCommentFormSchema}
							mutation={mutations.commentOnSuggestion}
							defaultValues={{
								tier: tierSuggestedTo(),
								suggestedId: targetUserId(),
							}}
						>
							{({ FormField }) => <FormField name="comment" />}
						</SendouForm>
					</SendouDialog>
				)}
			</Match>
		</Switch>
	);
}
