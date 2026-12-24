import { Loading, lazy, Show } from "solid-js";
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { FormMessage } from "~/components/FormMessage";
import { useUser } from "~/features/auth/core/user";
import { helpdeskNewPage } from "~/features/helpdesk/helpdesk-urls";
import { Trans, useTranslation } from "~/modules/i18n/useTranslation";

// lazy so those with a friend code, nearly everyone, don't load the form stack
const FriendCodeInput = lazy(() => import("~/components/FriendCodeInput"), {
	export: "FriendCodeInput",
});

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
						{friendCode() ? (
							<div class="font-bold text-center">SW-{friendCode()}</div>
						) : (
							<Loading>
								<FriendCodeInput />
							</Loading>
						)}
						<FormMessage type="info">
							{t("common:fc.altingWarning")}
						</FormMessage>
						{friendCode() ? (
							<FormMessage type="info">
								<Trans
									t={t as (key: string) => string}
									i18nKey="common:fc.changeHelp"
									components={{
										helpdeskLink: (text) => (
											<a
												href={helpdeskNewPage({
													category: "CHANGE_FRIEND_CODE",
												})}
											>
												{text}
											</a>
										),
									}}
								/>
							</FormMessage>
						) : null}
					</div>
				</SendouDialog>
			)}
		</Show>
	);
}
