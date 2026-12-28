import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { type Accessor, createMemo, Show } from "solid-js";
import { CustomThemeSelector } from "~/components/CustomThemeSelector";
import { Divider } from "~/components/Divider";
import { SendouButton } from "~/components/elements/Button";
import { FormWithConfirm } from "~/components/FormWithConfirm";
import { Trash2 } from "~/components/icons/lucide";
import { Main, mainStyles } from "~/components/Main";
import type { UserMapModePreferences } from "~/db/tables-json";
import { preferencesFromRaw } from "~/features/match-profile/banned-maps";
import { MapModePreferencesField } from "~/features/settings/components/MapModePreferencesField";
import { TeamGoBackButton } from "~/features/team/components/TeamGoBackButton";
import type { ThemeInput } from "~/features/theme/core/ThemePalette";
import type { CustomFieldRenderProps } from "~/form";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useMutation } from "~/hooks/useMutation";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as mutations from "../api/team-mutations";
import * as queries from "../api/team-queries";
import {
	editTeamFormSchema,
	updateTeamMapModePreferencesSchema,
} from "../team-schemas";
import styles from "./t.$customUrl.edit.module.css";

export const route = defineFileRoute("/t/:customUrl/edit", {
	preload: ({ params }) => void queries.teamEditForm(params.customUrl),
});

export const handle: SendouRouteHandle = {
	i18n: ["settings"],
};

type EditData = Awaited<ReturnType<typeof queries.teamEditForm>>;

export default function EditTeamPage(props: RouteProps<"/t/:customUrl/edit">) {
	const { t } = useTranslation(["common", "team"]);
	const data = createMemo(() => queries.teamEditForm(props.params.customUrl));

	useMetaTags(() => ({ title: "Editing team" }));

	return (
		<Main class="stack lg">
			<TeamGoBackButton />
			<div class={mainStyles.narrow}>
				<SendouForm
					schema={editTeamFormSchema}
					mutation={mutations.editTeam}
					title={t("team:editTeam.header", { teamName: data().team.name })}
					defaultValues={{
						customUrl: data().team.customUrl,
						name: data().team.name,
						tag: data().team.tag ?? "",
						bsky: data().team.bsky ?? "",
						bio: data().team.bio ?? "",
						logo: existingImage(data().team.avatarImgId, data().team.avatarUrl),
						banner: existingImage(
							data().team.bannerImgId,
							data().team.bannerUrl,
						),
					}}
					submitButtonText={t("common:actions.submit")}
					submitButtonTestId="edit-team-submit-button"
				>
					{({ FormField }) => (
						<>
							<FormField name="name" />
							<FormField name="tag" />
							<FormField name="bsky" />
							<FormField name="bio" />
							<FormField name="logo" />
							<FormField name="banner" />
						</>
					)}
				</SendouForm>
				<Divider class={styles.mapPreferencesDivider} smallText>
					{t("team:mapPreferences.header")}
				</Divider>
				<TeamMapModePreferences data={data} />
				{data().canAddCustomizedColors ? (
					<>
						<Divider class={styles.formDivider} smallText>
							{t("team:forms.customTheme.header")}
						</Divider>
						<TeamCustomThemeSelector data={data} />
					</>
				) : null}
			</div>
		</Main>
	);
}

function TeamMapModePreferences(props: { data: Accessor<EditData> }) {
	const { t } = useTranslation(["common", "team"]);
	const data = () => props.data();
	const removePreferences = useMutation(mutations.removeTeamMapModePreferences);

	return (
		<div class="stack md">
			{data().team.mapModePreferences ? (
				<FormWithConfirm
					dialogHeading={t("team:mapPreferences.remove.header", {
						teamName: data().team.name,
					})}
					onConfirm={() =>
						void removePreferences({ customUrl: data().team.customUrl })
					}
				>
					<SendouButton
						variant="minimal-destructive"
						size="small"
						icon={<Trash2 />}
						class="mx-auto"
						aria-label="Remove team map preferences"
					>
						{t("common:actions.remove")}
					</SendouButton>
				</FormWithConfirm>
			) : null}
			<div class="text-lighter text-sm text-center">
				{t("team:mapPreferences.explanation")}
			</div>
			{/* saved preferences remount the form so its defaults follow them */}
			<Show when={JSON.stringify(data().team.mapModePreferences ?? null)} keyed>
				{(_savedPreferences) => (
					<SendouForm
						schema={updateTeamMapModePreferencesSchema}
						mutation={mutations.updateTeamMapModePreferences}
						defaultValues={{
							customUrl: data().team.customUrl,
							mapModePreferences: preferencesFromRaw(
								data().team.mapModePreferences,
							),
						}}
						submitButtonText={t("common:actions.save")}
						submitButtonTestId="team-map-preferences-submit-button"
					>
						{({ FormField }) => (
							<FormField name="mapModePreferences">
								{(fieldProps: CustomFieldRenderProps) => (
									<MapModePreferencesField
										value={fieldProps.value as UserMapModePreferences}
										onChange={fieldProps.onChange}
									/>
								)}
							</FormField>
						)}
					</SendouForm>
				)}
			</Show>
		</div>
	);
}

function TeamCustomThemeSelector(props: { data: Accessor<EditData> }) {
	const updateTheme = useMutation(mutations.updateTeamCustomTheme);

	const handleSave = (themeInput: ThemeInput) => {
		void updateTheme({
			customUrl: props.data().team.customUrl,
			newValue: themeInput,
		});
	};

	const handleReset = () => {
		void updateTheme({
			customUrl: props.data().team.customUrl,
			newValue: null,
		});
	};

	return (
		<CustomThemeSelector
			initialTheme={props.data().customTheme}
			isSupporter={props.data().canAddCustomizedColors}
			isPersonalTheme={false}
			onSave={handleSave}
			onReset={handleReset}
			isPending={updateTheme.pending()}
		/>
	);
}
