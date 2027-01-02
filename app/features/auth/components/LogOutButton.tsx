import { SendouButton } from "~/components/elements/Button";
import { LogOut } from "~/components/icons/lucide";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { LogOutForm } from "./LogOutForm";

export function LogOutButton(props: {
	variant?: "outlined" | "minimal-destructive";
	class?: string;
}) {
	const { t } = useTranslation(["common"]);

	return (
		<LogOutForm class={props.class}>
			<SendouButton
				size="small"
				variant={props.variant ?? "outlined"}
				icon={<LogOut />}
				type="submit"
			>
				{t("common:header.logout")}
			</SendouButton>
		</LogOutForm>
	);
}
