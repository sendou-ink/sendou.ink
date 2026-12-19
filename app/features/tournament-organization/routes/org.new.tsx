import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form/SendouForm";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { SendouRouteHandle } from "~/utils/remix.server";
import * as mutations from "../api/organization-mutations";
import { newOrganizationSchema } from "../tournament-organization-schemas";

export const handle: SendouRouteHandle = {
	i18n: ["org"],
};

export default function NewOrganizationPage() {
	const isTournamentAdder = useHasRole("TOURNAMENT_ADDER");
	const { t } = useTranslation(["org"]);

	useMetaTags(() => ({ title: "New organization" }));

	return (
		<Show
			when={isTournamentAdder()}
			fallback={
				<Main class="stack items-center">
					<Alert variation="WARNING">{t("org:new.noPermissions")}</Alert>
				</Main>
			}
		>
			<Main halfWidth>
				<SendouForm
					title={t("org:new.heading")}
					schema={newOrganizationSchema}
					mutation={mutations.createOrganization}
				>
					{({ FormField }) => <FormField name="name" />}
				</SendouForm>
			</Main>
		</Show>
	);
}
