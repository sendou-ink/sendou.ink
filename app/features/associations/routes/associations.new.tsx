import { SendouDialog } from "~/components/elements/Dialog";
import { createNewAssociationSchema } from "~/features/associations/associations-schemas";
import { associationsPage } from "~/features/associations/associations-urls";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import * as mutations from "../api/association-mutations";

export const handle: SendouRouteHandle = {
	i18n: ["scrims"],
};

export default function AssociationsNewPage() {
	const { t } = useTranslation(["scrims"]);

	return (
		<SendouDialog
			heading={t("scrims:associations.forms.title")}
			onCloseTo={associationsPage()}
		>
			<SendouForm
				schema={createNewAssociationSchema}
				mutation={mutations.createAssociation}
			>
				{({ FormField }) => <FormField name="name" />}
			</SendouForm>
		</SendouDialog>
	);
}
