import { createMemo, Show } from "solid-js";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { AvatarAccessoryCard } from "~/features/avatar-accessory/components/AvatarAccessoryCard";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import * as mutations from "~/features/user-page/api/user-page-mutations";
import * as queries from "~/features/user-page/api/user-page-queries";
import { userEditProfileBaseSchema } from "~/features/user-page/user-page-schemas";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useCountryOptions } from "~/hooks/useCountryOptions";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { NoArgsQueryData } from "~/utils/types";
import { DiscordSyncCard } from "./DiscordSyncCard";
import { ViewProfileButton } from "./ViewProfileButton";

type ProfileFormData = NonNullable<
	NoArgsQueryData<typeof queries.userProfileForm>
>;

export function ProfileTab() {
	const { t } = useTranslation(["common"]);
	const refreshOwnCard = useRefreshOwnUserCard();
	const data = createMemo(() => queries.userProfileForm());
	const isSupporter = useHasRole("SUPPORTER");
	const isArtist = useHasRole("ARTIST");

	const countryOptions = useCountryOptions();

	return (
		<Show when={data()}>
			{(profileData) => (
				<div class="stack md-plus">
					<ViewProfileButton />
					<DiscordSyncCard />
					<Show when={profileData().avatarAccessories}>
						{(avatarAccessories) => (
							<AvatarAccessoryCard
								available={avatarAccessories().available}
								avatar={avatarAccessories().avatar}
								wearing={avatarAccessories().wearing}
							/>
						)}
					</Show>
					<FriendCodePopover />
					<SendouForm
						schema={userEditProfileBaseSchema}
						defaultValues={defaultValues(profileData().user)}
						mutation={mutations.editProfile}
						onSuccess={refreshOwnCard}
						resetOnSuccess
						fullWidth
						submitButtonText={t("common:actions.save")}
					>
						{({ FormField }) => (
							<>
								<FormField name="customName" />
								<FormField name="customUrl" />
								<FormField name="customAvatar" disabled={!isSupporter()} />
								<FormField name="inGameName" />
								<FormField name="pronouns" />
								<FormField name="country" options={countryOptions()} />
								{isArtist() ? (
									<>
										<FormField name="commissionsOpen" />
										<FormField name="commissionText" />
									</>
								) : null}
							</>
						)}
					</SendouForm>
				</div>
			)}
		</Show>
	);
}

function defaultValues(user: ProfileFormData["user"]) {
	return {
		customAvatar: existingImage(user.customAvatarImgId, user.customAvatarUrl),
		customName: user.customName ?? "",
		customUrl: user.customUrl ?? "",
		inGameName: user.inGameName ?? "",
		pronouns: pronounsDefaultValue(user.pronouns),
		country: user.country ?? null,
		commissionsOpen: Boolean(user.commissionsOpen),
		commissionText: user.commissionText ?? "",
	};
}

function pronounsDefaultValue(
	pronouns: { subject: string; object: string } | null,
): [string | null, string | null] {
	if (!pronouns) return [null, null];
	return [pronouns.subject, pronouns.object];
}
