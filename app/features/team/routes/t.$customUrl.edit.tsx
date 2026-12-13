import { Show } from "solid-js";
import { ActionButton } from "~/components/ActionButton";
import { CustomThemeSelector } from "~/components/CustomThemeSelector";
import { Divider } from "~/components/Divider";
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
import { useLoaderData } from "~/glue/matches";
import { useActionSubmit } from "~/hooks/useActionSubmit";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import type { loader } from "../loaders/t.$customUrl.edit.server";
import {
	editTeamActionSchema,
	editTeamFormSchema,
	updateTeamCustomThemeSchema,
	updateTeamMapModePreferencesSchema,
} from "../team-schemas";
import styles from "./t.$customUrl.edit.module.css";

export const handle: SendouRouteHandle = {
	i18n: ["settings"],
};

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "Editing team",
		location: args.location,
	});
};

export default function EditTeamPage() {
	const { t } = useTranslation(["common", "team"]);
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg">
			<TeamGoBackButton />
			<div class={mainStyles.narrow}>
				<SendouForm
					schema={editTeamFormSchema}
					title={t("team:editTeam.header", { teamName: data.team.name })}
					defaultValues={{
						name: data.team.name,
						tag: data.team.tag ?? "",
						bsky: data.team.bsky ?? "",
						bio: data.team.bio ?? "",
						logo: existingImage(data.team.avatarImgId, data.team.avatarUrl),
						banner: existingImage(data.team.bannerImgId, data.team.bannerUrl),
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
				<TeamMapModePreferences />
				{data.canAddCustomizedColors ? (
					<>
						<Divider class={styles.formDivider} smallText>
							{t("team:forms.customTheme.header")}
						</Divider>
						<TeamCustomThemeSelector />
					</>
				) : null}
			</div>
		</Main>
	);
}

function TeamMapModePreferences() {
	const { t } = useTranslation(["common", "team"]);
	const data = useLoaderData<typeof loader>();

	return (
		<div class="stack md">
			{data.team.mapModePreferences ? (
				<ActionButton
					schema={editTeamActionSchema}
					action="REMOVE_MAP_MODE_PREFERENCES"
					variant="minimal-destructive"
					size="small"
					icon={<Trash2 />}
					class="mx-auto"
					aria-label="Remove team map preferences"
					confirm={{
						dialogHeading: t("team:mapPreferences.remove.header", {
							teamName: data.team.name,
						}),
					}}
				>
					{t("common:actions.remove")}
				</ActionButton>
			) : null}
			<div class="text-lighter text-sm text-center">
				{t("team:mapPreferences.explanation")}
			</div>
			{/* saved preferences remount the form so its defaults follow them */}
			<Show when={JSON.stringify(data.team.mapModePreferences ?? null)} keyed>
				{(_savedPreferences) => (
					<SendouForm
						schema={updateTeamMapModePreferencesSchema}
						defaultValues={{
							mapModePreferences: preferencesFromRaw(
								data.team.mapModePreferences,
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

function TeamCustomThemeSelector() {
	const data = useLoaderData<typeof loader>();
	const { submit, state } = useActionSubmit(updateTeamCustomThemeSchema, {
		encType: "application/json",
	});

	const handleSave = (themeInput: ThemeInput) => {
		submit("UPDATE_CUSTOM_THEME", { newValue: themeInput });
	};

	const handleReset = () => {
		submit("UPDATE_CUSTOM_THEME", { newValue: null });
	};

	return (
		<CustomThemeSelector
			initialTheme={data.customTheme}
			isSupporter={data.canAddCustomizedColors}
			isPersonalTheme={false}
			onSave={handleSave}
			onReset={handleReset}
			fetcherState={state()}
		/>
	);
}
