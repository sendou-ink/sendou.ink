import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { FriendCodePopover } from "~/components/FriendCodePopover";
import { AvatarAccessoryCard } from "~/features/avatar-accessory/components/AvatarAccessoryCard";
import { useRefreshOwnUserCard } from "~/features/user-card/user-card-hooks";
import { existingImage } from "~/form/image-field";
import { SendouForm } from "~/form/SendouForm";
import { useCountryOptions } from "~/hooks/useCountryOptions";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import * as mutations from "../api/user-page-mutations";
import * as queries from "../api/user-page-queries";
import { DiscordSyncCard } from "../components/DiscordSyncCard";
import { SubPageHeader } from "../components/SubPageHeader";
import { useUserPageLayoutData } from "../user-page-hooks";
import { userEditProfileBaseSchema } from "../user-page-schemas";

export const route = defineFileRoute("/u/:identifier/edit", {
	preload: ({ params }) => {
		void queries.userProfileForm(params.identifier);
	},
});

export default function UserEditPage(props: RouteProps<"/u/:identifier/edit">) {
	const { t } = useTranslation(["common", "user"]);
	const refreshOwnCard = useRefreshOwnUserCard();
	const layoutData = useUserPageLayoutData();
	const data = createMemo(() =>
		queries.userProfileForm(props.params.identifier),
	);
	const isSupporter = useHasRole("SUPPORTER");
	const isArtist = useHasRole("ARTIST");

	const countryOptions = useCountryOptions();

	const defaultValues = () => ({
		customAvatar: existingImage(
			data().user.customAvatarImgId,
			data().user.customAvatarUrl,
		),
		customName: data().user.customName ?? "",
		customUrl: layoutData().user.customUrl ?? "",
		inGameName: data().user.inGameName ?? "",
		pronouns: pronounsDefaultValue(data().user.pronouns),
		country: data().user.country ?? null,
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
				<Show when={data().avatarAccessories}>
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
					mutation={mutations.editProfile}
					onSuccess={refreshOwnCard}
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
		</div>
	);
}

function pronounsDefaultValue(
	pronouns: { subject: string; object: string } | null,
): [string | null, string | null] {
	if (!pronouns) return [null, null];
	return [pronouns.subject, pronouns.object];
}
