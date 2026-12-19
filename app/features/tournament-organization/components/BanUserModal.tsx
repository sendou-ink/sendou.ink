import { SendouButton } from "~/components/elements/Button";
import { SendouDialog } from "~/components/elements/Dialog";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import * as mutations from "../api/organization-mutations";
import { banUserFormSchema } from "../tournament-organization-schemas";

export function BanUserModal(props: { organizationSlug: string }) {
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
			<SendouForm
				schema={banUserFormSchema}
				defaultValues={{ organizationSlug: props.organizationSlug }}
				mutation={mutations.banUser}
			>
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
