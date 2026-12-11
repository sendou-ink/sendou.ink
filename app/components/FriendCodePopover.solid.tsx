// twin-of: FriendCodePopover.tsx@87911f1d6f51
import { Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { FriendCodeInput } from "~/components/FriendCodeInput";
import { useUser } from "~/features/auth/core/user";
import { useTranslation } from "~/modules/i18n/useTranslation";

export function FriendCodePopover(props: { size?: "small" }) {
	const { t } = useTranslation(["common"]);
	const user = useUser();
	const friendCode = () => user()?.friendCode;

	return (
		// remounted (closing it) once the friend code is set
		<Show when={String(Boolean(friendCode()))} keyed>
			{(_hasFriendCode) => (
				<SendouDialog
					isDismissable
					heading={t("common:fc.title")}
					trigger={
						<SendouButton variant="outlined" size={props.size}>
							{friendCode() ? `SW-${friendCode()}` : t("common:fc.set")}
						</SendouButton>
					}
				>
					<div class="stack md">
						<FriendCodeInput friendCode={friendCode()} />
						<FormMessage type="info">
							{t("common:fc.altingWarning")}
						</FormMessage>
						{friendCode() ? (
							<FormMessage type="info">{t("common:fc.changeHelp")}</FormMessage>
						) : null}
					</div>
				</SendouDialog>
			)}
		</Show>
	);
}
