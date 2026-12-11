import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SendouButton } from "~/components/elements/Button";
import { unsubscribeFromPush } from "~/features/notifications/core/pushSubscription";
import { LOG_OUT_URL } from "~/utils/urls";

/** Logs the user out, first unsubscribing this browser from their push notifications. */
export function LogOutButton({ className }: { className?: string }) {
	const { t } = useTranslation(["common"]);

	const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const form = event.currentTarget;
		await unsubscribeFromPush();
		form.submit();
	};

	return (
		<form
			method="post"
			action={LOG_OUT_URL}
			className={className}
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
