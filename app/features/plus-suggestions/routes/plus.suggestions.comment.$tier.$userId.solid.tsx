// twin-of: plus.suggestions.comment.$tier.$userId.tsx@f7b845c2c812
import { Match, Switch } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { Redirect } from "~/components/Redirect";
import { useUser } from "~/features/auth/core/user";
import {
	plusSuggestionCommentPage,
	plusSuggestionPage,
} from "~/features/plus-suggestions/plus-suggestions-urls";
import { SendouForm } from "~/form/SendouForm";
import { useMatches } from "~/glue/matches";
import { isPlusTier } from "../plus-suggestions-constants";
import { followUpCommentFormSchema } from "../plus-suggestions-schemas";
import { canAddCommentToSuggestionFE } from "../plus-suggestions-utils";
import type { PlusSuggestionsLoaderData } from "./plus.suggestions";

export default function PlusCommentModalPage() {
	const user = useUser();
	const matches = useMatches();
	const data = () => matches().at(-2)!.loaderData as PlusSuggestionsLoaderData;
	const params = () => matches().at(-1)!.params;

	const targetUserId = () => Number(params().userId);
	const tierSuggestedTo = () => Number(params().tier);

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
			{/* the parent only loads one tier, so a link missing the tier param (an old bookmark) is redirected */}
			<Match when={data().tier !== tierSuggestedTo()}>
				<Redirect
					to={plusSuggestionCommentPage({
						tier: tierSuggestedTo(),
						userId: targetUserId(),
					})}
				/>
			</Match>
			<Match when={!canComment()}>
				<Redirect to={plusSuggestionPage()} />
			</Match>
			<Match when={userBeingCommented()}>
				{(commented) => (
					<SendouDialog
						heading={`${commented().suggested.username}'s +${tierSuggestedTo()} suggestion`}
						onCloseTo={plusSuggestionPage()}
					>
						<SendouForm
							schema={followUpCommentFormSchema}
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
