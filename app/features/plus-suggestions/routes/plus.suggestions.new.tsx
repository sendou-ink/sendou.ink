import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { SendouDialog } from "~/components/elements/Dialog";
import { plusSuggestionPage } from "~/features/plus-suggestions/plus-suggestions-urls";
import { SendouForm } from "~/form/SendouForm";
import { useSearchParamsTyped } from "~/modules/search-params/hooks";
import * as mutations from "../api/plus-suggestion-mutations";
import * as queries from "../api/plus-suggestion-queries";
import { newSuggestionFormSchema } from "../plus-suggestions-schemas";
import { plusSuggestionsSearchParams } from "../plus-suggestions-search-params";

export const route = defineFileRoute("/plus/suggestions/new", {
	preload: () => void queries.suggestableTiers(),
});

export default function PlusNewSuggestionModalPage() {
	const suggestableTiers = createMemo(() => queries.suggestableTiers());
	const [searchParams] = useSearchParamsTyped(plusSuggestionsSearchParams);

	const tierOptions = () =>
		suggestableTiers().map((tier) => ({
			value: String(tier),
			label: `+${tier}`,
		}));

	return (
		<SendouDialog
			heading="Adding a new suggestion"
			onCloseTo={plusSuggestionPage({ tier: searchParams().tier })}
		>
			<SendouForm
				schema={newSuggestionFormSchema}
				mutation={mutations.suggestUser}
				defaultValues={{ tier: tierOptions()[0].value }}
			>
				{({ FormField }) => (
					<>
						<FormField name="tier" options={tierOptions()} />
						<FormField name="userId" />
						<FormField name="comment" />
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}
