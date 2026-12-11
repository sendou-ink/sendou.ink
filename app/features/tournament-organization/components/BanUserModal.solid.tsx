// twin-of: BanUserModal.tsx@9a0f9d8ac192
import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { banUserActionSchema } from "../tournament-organization-schemas";

export function BanUserModal() {
	const { t } = useTranslation(["org"]);

	return (
		<SendouDialog
			heading={t("org:banned.banModal.title")}
			trigger={
				<SendouButton variant="outlined" size="small">
					{t("org:banned.ban")}
				</SendouButton>
			}
			showCloseButton
		>
			<SendouForm schema={banUserActionSchema}>
				{({ FormField }) => (
					<>
						<FormField name="userId" />
						<FormField name="privateNote" />
						<FormField name="expiresAt" />
					</>
				)}
			</SendouForm>
		</SendouDialog>
	);
}
