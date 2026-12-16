import { useLocation } from "@solidjs/router";
import { Show } from "solid-js";
import { Divider } from "~/components/Divider";
import { LinkButton } from "~/components/elements/Button";
import { FormMessage } from "~/components/FormMessage";
import { Pencil } from "~/components/icons/lucide";
import type { UserMapModePreferences } from "~/db/tables-json";
import { preferencesFromRaw } from "~/features/match-profile/banned-maps";
import { userCardEditPage } from "~/features/user-card/user-card-urls";
import type { CustomFieldRenderProps } from "~/form/FormField";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { loader } from "../loaders/settings.server";
import { updateMatchProfileSchema } from "../match-profile-schemas";
import { MATCH_PROFILE_WEAPON_POOL_ID } from "../settings-constants";
import { MapModePreferencesField } from "./MapModePreferencesField";
import { NoScreenSetting } from "./NoScreenSetting";

export function MatchProfileTab() {
	const { t } = useTranslation(["user", "settings"]);
	const data = useLoaderData<typeof loader>();
	const location = useLocation();

	return (
		<Show when={data.matchProfile}>
			{(matchProfile) => (
				<div class="stack md">
					<LinkButton
						to={userCardEditPage({
							returnTo: `${location.pathname}${location.search}`,
						})}
						size="small"
						variant="outlined"
						icon={<Pencil />}
						class="self-start"
					>
						{t("user:card.edit.title")}
					</LinkButton>
					<SendouForm
						schema={updateMatchProfileSchema}
						defaultValues={{
							mapModePreferences: preferencesFromRaw(
								matchProfile().mapModePreferences,
							),
							weaponPool: (matchProfile().weaponPool ?? []).map((w) => ({
								id: w.weaponSplId,
								isFavorite: Boolean(w.isFavorite),
							})),
							vc: matchProfile().vc ?? "NO",
							languages: matchProfile().languages ?? [],
						}}
						revalidateRoot
						fullWidth
					>
						{({ FormField }) => (
							<>
								<FormField name="mapModePreferences">
									{(fieldProps: CustomFieldRenderProps) => (
										<MapModePreferencesField
											value={fieldProps.value as UserMapModePreferences}
											onChange={fieldProps.onChange}
											mapResults={data.mapResults ?? undefined}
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
					<NoScreenSetting isEnabled={Boolean(matchProfile().noScreenNew)} />
				</div>
			)}
		</Show>
	);
}
