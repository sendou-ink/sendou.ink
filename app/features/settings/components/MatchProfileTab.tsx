import { createMemo, Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { FormMessage } from "~/components/FormMessage";
import type { UserMapModePreferences } from "~/db/tables-json";
import { preferencesFromRaw } from "~/features/match-profile/banned-maps";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/settings-mutations";
import * as queries from "../api/settings-queries";
import { updateMatchProfileSchema } from "../match-profile-schemas";
import { MATCH_PROFILE_WEAPON_POOL_ID } from "../settings-constants";
import { MapModePreferencesField } from "./MapModePreferencesField";
import { NoScreenSetting } from "./NoScreenSetting";

export function MatchProfileTab() {
	const { t } = useTranslation(["common", "settings"]);
	const data = createMemo(() => queries.matchProfile());

	return (
		<Show when={data()}>
			{(profileData) => (
				<div class="stack md">
					<SendouForm
						schema={updateMatchProfileSchema}
						mutation={mutations.updateMatchProfile}
						defaultValues={{
							mapModePreferences: preferencesFromRaw(
								profileData().matchProfile.mapModePreferences,
							),
							weaponPool: (profileData().matchProfile.weaponPool ?? []).map(
								(w) => ({
									id: w.weaponSplId,
									isFavorite: Boolean(w.isFavorite),
								}),
							),
							vc: profileData().matchProfile.vc ?? "NO",
							languages: profileData().matchProfile.languages ?? [],
						}}
						fullWidth
						submitButtonText={t("common:actions.save")}
					>
						{({ FormField }) => (
							<>
								<FormField name="mapModePreferences">
									{(fieldProps: CustomFieldRenderProps) => (
										<MapModePreferencesField
											value={fieldProps.value as UserMapModePreferences}
											onChange={fieldProps.onChange}
											mapResults={profileData().mapResults}
										/>
									)}
								</FormField>
								<FormMessage type="info">
									{t("settings:matchProfile.maps.teamPreferencesHint")}
								</FormMessage>
								<div id={MATCH_PROFILE_WEAPON_POOL_ID}>
									<FormField name="weaponPool" />
								</div>
								<FormField name="vc" />
								<FormField name="languages" />
							</>
						)}
					</SendouForm>
					<Divider class="my-2" />
					<NoScreenSetting
						isEnabled={Boolean(profileData().matchProfile.noScreenNew)}
					/>
				</div>
			)}
		</Show>
	);
}
