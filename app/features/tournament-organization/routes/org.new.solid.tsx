// twin-of: org.new.tsx@09e8ff4ddf5a

import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form/SendouForm";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useHasRole } from "~/modules/permissions/hooks";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { newOrganizationSchema } from "../tournament-organization-schemas";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "New organization",
		location: args.location,
	});
};

export const handle: SendouRouteHandle = {
	i18n: ["org"],
};

export default function NewOrganizationPage() {
	const isTournamentAdder = useHasRole("TOURNAMENT_ADDER");
	const { t } = useTranslation(["org"]);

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
				<SendouForm title={t("org:new.heading")} schema={newOrganizationSchema}>
					{({ FormField }) => <FormField name="name" />}
				</SendouForm>
			</Main>
		</Show>
	);
}
