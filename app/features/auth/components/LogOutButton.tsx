import { SendouButton } from "~/components/elements/Button";
import { LogOut } from "~/components/icons/lucide";
import { unsubscribeFromPush } from "~/features/notifications/core/pushSubscription";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { LOG_OUT_URL } from "~/utils/urls";

/** Logs the user out, first unsubscribing this browser from their push notifications. */
export function LogOutButton(props: { class?: string }) {
	const { t } = useTranslation(["common"]);

	const handleSubmit = async (
		event: SubmitEvent & { currentTarget: HTMLFormElement },
	) => {
		event.preventDefault();
		const form = event.currentTarget;
		await unsubscribeFromPush();
		form.submit();
	};

	return (
		<form
			method="post"
			action={LOG_OUT_URL}
			class={props.class}
			onSubmit={handleSubmit}
		>
			<SendouButton
				size="small"
				variant="outlined"
				icon={<LogOut />}
				type="submit"
			>
				{t("common:header.logout")}
			</SendouButton>
		</form>
	);
}
