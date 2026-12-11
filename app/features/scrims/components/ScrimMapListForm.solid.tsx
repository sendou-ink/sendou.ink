// twin-of: ScrimMapListForm.tsx@18e7c05a1659
import { Match, Switch } from "solid-js";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { loader } from "../loaders/scrims.$id.server";
import { submitMapListFormSchema } from "../scrims-schemas";

type SourceValue = "POOL" | "TOURNAMENT" | "FROM_POST";

export function ScrimMapListForm() {
	const { t } = useTranslation(["scrims"]);
	const data = useLoaderData<typeof loader>();
	const postTournamentName = () => {
		const postTournament = data.post.mapsTournament;
		const isPostAuthorSide = data.mapByMap.viewerSide === "ALPHA";

		return postTournament !== null && isPostAuthorSide
			? postTournament.name
			: null;
	};

	return (
		<div data-testid="scrim-map-list-form">
			<SendouForm
				title={t("scrims:mapByMap.submitListHeading")}
				schema={submitMapListFormSchema}
				submitButtonTestId="submit-map-list-button"
				fullWidth
				defaultValues={{
					source: postTournamentName() !== null ? "FROM_POST" : "TOURNAMENT",
				}}
			>
				{() => (
					<>
						<SourceField postTournamentName={postTournamentName()} />
						<SourceDependentFields />
					</>
				)}
			</SendouForm>
		</div>
	);
}

function SourceField(props: { postTournamentName: string | null }) {
	const { t } = useTranslation(["forms"]);

	const items = () => {
		const postTournamentName = props.postTournamentName;

		return postTournamentName
			? [
					{ value: "FROM_POST", label: () => postTournamentName },
					{
						value: "POOL",
						label: () => t("forms:options.scrimMapSource.POOL"),
					},
				]
			: [
					{
						value: "TOURNAMENT",
						label: () => t("forms:options.scrimMapSource.TOURNAMENT"),
					},
					{
						value: "POOL",
						label: () => t("forms:options.scrimMapSource.POOL"),
					},
				];
	};

	return <FormField name="source" options={items()} />;
}

function SourceDependentFields() {
	const source = useFormValue("source") as () => SourceValue;
	const quickFill = useMapPoolQuickFill();

	return (
		<Switch>
			<Match when={source() === "POOL"}>
				<FormField name="serializedPool" options={{ quickFill: quickFill() }} />
			</Match>
			<Match when={source() === "TOURNAMENT"}>
				<FormField name="tournamentId" />
			</Match>
		</Switch>
	);
}
