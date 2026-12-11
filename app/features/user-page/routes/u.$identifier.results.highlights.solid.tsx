// twin-of: u.$identifier.results.highlights.tsx@34916fd3e36e
import { useLocation } from "@solidjs/router";
import { FormErrors } from "~/components/FormErrors";
import { SubmitButton } from "~/components/SubmitButton";
import { UserResultsTable } from "~/features/user-page/components/UserResultsTable";
import { useFetcher } from "~/glue/fetcher";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { loader } from "../loaders/u.$identifier.results.server";
import styles from "./u.$identifier.results.highlights.module.css";

export default function ResultHighlightsEditPage() {
	const { t } = useTranslation(["common", "user"]);
	const data = useLoaderData<typeof loader>();
	const location = useLocation();
	const fetcher = useFetcher<{ errors?: string[] }>();

	const formAction = () => `${location.pathname}${location.search}`;

	return (
		<div class={styles.highlightsContainer}>
			<form
				id="highlights-form"
				method="post"
				action={formAction()}
				class="stack md items-start"
				onSubmit={(event) => {
					event.preventDefault();
					void fetcher.submit(event.currentTarget, {
						method: "post",
						action: formAction(),
					});
				}}
			>
				<h2 class="text-start">{t("user:results.highlights.choose")}</h2>
				<div class={styles.resultsTableWrapper}>
					<fieldset class={styles.resultsTableHighlights}>
						<legend>{t("user:results.highlights.explanation")}</legend>
						<UserResultsTable
							id="user-results-highlight-selection"
							results={data.results.value}
							hasHighlightCheckboxes
						/>
					</fieldset>
				</div>
			</form>
			<div class={styles.highlightsStickyButton}>
				<FormErrors namespace="user" errors={fetcher.data()?.errors} />
				<SubmitButton form="highlights-form" state={fetcher.state()}>
					{t("common:actions.save")}
				</SubmitButton>
			</div>
		</div>
	);
}
