import { Show } from "solid-js";
import { LinkButton } from "~/components/elements/Button";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { userPage } from "~/utils/urls";

export function ViewProfileButton() {
	const { t } = useTranslation(["common"]);
	const user = useUser();

	return (
		<Show when={user()}>
			{(loggedInUser) => (
				<LinkButton
					to={userPage(loggedInUser())}
					variant="outlined"
					size="small"
					class="self-start"
				>
					{t("common:presence.viewProfile")}
				</LinkButton>
			)}
		</Show>
	);
}
