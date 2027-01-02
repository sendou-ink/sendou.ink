import { defineFileRoute } from "@solidjs/router/fs";
import * as R from "remeda";
import { createMemo, Show } from "solid-js";
import type * as v from "valibot";
import {
	BaseVisibilityFormField,
	NotFoundVisibilityFormField,
} from "~/features/associations/components/VisibilityFormFields";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { FormField as UntypedFormField } from "~/form/FormField";
import {
	SendouForm,
	useFormFieldContext,
	useFormValue,
} from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { localTimeZone } from "~/utils/dates";
import { ogPageImage } from "~/utils/meta-tags";
import { Main } from "../../../components/Main";
import * as mutations from "../api/scrim-post-mutations";
import type { ScrimPostFormData } from "../api/scrim-post-queries";
import * as queries from "../api/scrim-post-queries";
import { ScrimSchedulePicker } from "../components/ScrimSchedulePicker";
import { WithFormField } from "../components/WithFormField";
import * as Scrim from "../core/Scrim";
import { SCRIM } from "../scrims-constants";
import { scrimsNewFormSchema } from "../scrims-schemas";

export const route = defineFileRoute("/scrims/new", {
	preload: () => {
		void queries.scrimPostForm();
	},
});

type FormFields = v.InferOutput<typeof scrimsNewFormSchema>;

export default function NewScrimPage() {
	const { t } = useTranslation(["scrims"]);
	const data = createMemo(() => queries.scrimPostForm());

	useMetaTags(() => ({
		title: "New scrim post",
		image: ogPageImage("scrims"),
	}));

	const teams = () => data().teams.filter(Scrim.hasEnoughMembersToScrim);
	const defaultTeam = () =>
		teams().find((team) => team.isMainTeam) ?? teams()[0];

	return (
		<Main>
			<SendouForm
				schema={scrimsNewFormSchema}
				mutation={mutations.createPost}
				title={t("scrims:forms.title")}
				defaultValues={{
					postText: "",
					at: Temporal.Now.instant(),
					rangeEnd: null,
					baseVisibility: "PUBLIC",
					notFoundVisibility: { at: null, forAssociation: "PUBLIC" },
					from: defaultTeam()
						? { mode: "TEAM", teamId: defaultTeam()!.id }
						: {
								mode: "PICKUP",
								users: R.times(
									SCRIM.MAX_PICKUP_SIZE_EXCLUDING_OWNER,
									() => null,
								) as unknown as number[],
							},
					managedByAnyone: true,
					maps: "NO_PREFERENCE",
					mapsTournamentId: null,
				}}
			>
				{({ FormField }) => (
					<>
						<FormField name="from">
							{(fieldProps: CustomFieldRenderProps) => (
								<WithFormField
									usersTeams={teams()}
									recentPickupRosters={data().recentPickupRosters}
									{...fieldProps}
								/>
							)}
						</FormField>

						<SchedulePicker
							schedule={data().schedule}
							scheduleUsers={data().scheduleUsers}
							teams={data().teams}
						/>

						<FormField name="at" />
						<FormField name="rangeEnd" />

						<FormField name="baseVisibility">
							{(fieldProps: CustomFieldRenderProps) => (
								<BaseVisibilityFormField
									associations={data().associations}
									{...fieldProps}
								/>
							)}
						</FormField>

						<NotFoundVisibilityFormField associations={data().associations} />

						<FormField name="divs" />

						<FormField name="maps" />

						<MapsTournamentFormField />

						<FormField name="postText" />

						<FormField name="managedByAnyone" />
					</>
				)}
			</SendouForm>
		</Main>
	);
}

function SchedulePicker(
	props: Pick<ScrimPostFormData, "schedule" | "scheduleUsers" | "teams">,
) {
	const { setValue } = useFormFieldContext();
	const from = useFormValue("from") as () => FormFields["from"] | null;
	const at = useFormValue("at") as () => Temporal.PlainDateTime | undefined;

	return (
		<Show when={from()}>
			{(shownFrom) => (
				<ScrimSchedulePicker
					schedule={props.schedule}
					scheduleUsers={props.scheduleUsers}
					teams={props.teams}
					from={shownFrom()}
					at={at()?.toZonedDateTime(localTimeZone()).toInstant()}
					onPick={(pick) => {
						setValue(
							"at",
							pick.at.toZonedDateTimeISO(localTimeZone()).toPlainDateTime(),
						);
						setValue("rangeEnd", pick.rangeEnd);
					}}
				/>
			)}
		</Show>
	);
}

function MapsTournamentFormField() {
	const maps = useFormValue("maps");

	return (
		<Show when={maps() === "TOURNAMENT"}>
			<UntypedFormField name="mapsTournamentId" />
		</Show>
	);
}
