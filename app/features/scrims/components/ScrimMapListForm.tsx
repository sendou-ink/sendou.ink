import { Match, Switch } from "solid-js";
import { useMapPoolQuickFill } from "~/components/MapPoolPicker";
import { FormField } from "~/form/FormField";
import { SendouForm, useFormValue } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/scrim-match-mutations";
import { useScrimMapByMap, useScrimMatch } from "../scrims-hooks";
import { submitMapListFormSchema } from "../scrims-schemas";

type SourceValue = "POOL" | "TOURNAMENT" | "FROM_POST";

export function ScrimMapListForm() {
	const { t } = useTranslation(["scrims"]);
	const scrim = useScrimMatch();
	const mapByMap = useScrimMapByMap();
	const postTournamentName = () => {
		const postTournament = scrim().post.mapsTournament;
		const isPostAuthorSide = mapByMap().viewerSide === "ALPHA";

		return postTournament !== null && isPostAuthorSide
			? postTournament.name
			: null;
	};

	return (
		<div data-testid="scrim-map-list-form">
			<SendouForm
				title={t("scrims:mapByMap.submitListHeading")}
				schema={submitMapListFormSchema}
				mutation={mutations.submitMapList}
				submitButtonTestId="submit-map-list-button"
				fullWidth
				defaultValues={{
					scrimPostId: scrim().post.id,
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
