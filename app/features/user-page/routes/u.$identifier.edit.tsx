import { Show } from "solid-js";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { AvatarAccessoryCard } from "~/features/avatar-accessory/components/AvatarAccessoryCard";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useLoaderData } from "~/glue/matches";
import { useCountryOptions } from "~/hooks/useCountryOptions";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { DiscordSyncCard } from "../components/DiscordSyncCard";
import { SubPageHeader } from "../components/SubPageHeader";
import type { loader } from "../loaders/u.$identifier.edit.server";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userEditProfileBaseSchema } from "../user-page-schemas";

export const handle: SendouRouteHandle = {
	i18n: ["common", "user"],
};

export default function UserEditPage() {
	const { t } = useTranslation(["common", "user"]);
	const layoutData = useUserPageLayoutData();
	const data = useLoaderData<typeof loader>();
	const isSupporter = useHasRole("SUPPORTER");
	const isArtist = useHasRole("ARTIST");

	const countryOptions = useCountryOptions();

	const defaultValues = () => ({
		customAvatar: existingImage(
			data.user.customAvatarImgId,
			data.user.customAvatarUrl,
		),
		customName: data.user.customName ?? "",
		customUrl: layoutData().user.customUrl ?? "",
		inGameName: data.user.inGameName ?? "",
		pronouns: pronounsDefaultValue(data.user.pronouns),
		country: data.user.country ?? null,
		commissionsOpen: Boolean(layoutData().user.commissionsOpen),
		commissionText: layoutData().user.commissionText ?? "",
	});

	return (
		<div class="stack lg">
			<SubPageHeader
				user={layoutData().user}
				title={t("user:widgets.editProfile")}
			/>
			<div class="half-width stack md-plus">
				<DiscordSyncCard />
				<Show when={data.avatarAccessories}>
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
					defaultValues={defaultValues()}
					submitButtonText={t("common:actions.save")}
					revalidateRoot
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
		</div>
	);
}

function pronounsDefaultValue(
	pronouns: { subject: string; object: string } | null,
): [string | null, string | null] {
	if (!pronouns) return [null, null];
	return [pronouns.subject, pronouns.object];
}
