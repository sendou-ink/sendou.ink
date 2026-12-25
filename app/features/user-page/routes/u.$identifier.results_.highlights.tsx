import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { UserResultsTable } from "~/features/user-page/components/UserResultsTable";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import * as mutations from "../api/user-page-mutations";
import * as queries from "../api/user-page-queries";
import {
	HIGHLIGHT_CHECKBOX_NAME,
	HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME,
} from "../user-page-constants";
import { userResultsSearchParams } from "../user-page-search-params";
import styles from "./u.$identifier.results_.highlights.module.css";

export const route = defineFileRoute("/u/:identifier/results/highlights", {
	preload: ({ params, location }) => {
		void queries.userResultHighlights(
			params.identifier,
			userResultsSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
});

export default function ResultHighlightsEditPage(
	props: RouteProps<"/u/:identifier/results/highlights">,
) {
	const { t } = useTranslation(["common", "user"]);
	const searchParams = useLocationSearchParams(userResultsSearchParams);
	const data = createMemo(() =>
		queries.userResultHighlights(props.params.identifier, searchParams()),
	);
	const updateHighlights = useMutation(mutations.updateResultHighlights);

	const checkedIds = (formData: FormData, name: string) =>
		formData.getAll(name).map(Number);

	return (
		<div class={styles.highlightsContainer}>
			<form
				id="highlights-form"
				class="stack md items-start"
				onSubmit={(event) => {
					event.preventDefault();
					const formData = new FormData(event.currentTarget);
					void updateHighlights({
						[HIGHLIGHT_CHECKBOX_NAME]: checkedIds(
							formData,
							HIGHLIGHT_CHECKBOX_NAME,
						),
						[HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME]: checkedIds(
							formData,
							HIGHLIGHT_TOURNAMENT_CHECKBOX_NAME,
						),
					});
				}}
			>
				<h2 class="text-start">{t("user:results.highlights.choose")}</h2>
				<div class={styles.resultsTableWrapper}>
					<fieldset class={styles.resultsTableHighlights}>
						<legend>{t("user:results.highlights.explanation")}</legend>
						<UserResultsTable
							id="user-results-highlight-selection"
							results={data().results.value}
							hasHighlightCheckboxes
						/>
					</fieldset>
				</div>
			</form>
			<div class={styles.highlightsStickyButton}>
				<SendouButton
					type="submit"
					form="highlights-form"
					isPending={updateHighlights.pending()}
					testId="submit-button"
				>
					{t("common:actions.save")}
				</SendouButton>
			</div>
		</div>
	);
}
