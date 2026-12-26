import { defineFileRoute } from "@solidjs/router/fs";
import { createMemo, Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { SendouRouteHandle } from "~/utils/route-handle";
import { NEW_TEAM_PAGE, navIconUrl } from "~/utils/urls";
import * as mutations from "../api/team-mutations";
import * as queries from "../api/team-queries";
import { createTeamSchema } from "../team-schemas";

export const route = defineFileRoute("/t/new", {
	preload: () => void queries.newTeam(),
});

export const handle: SendouRouteHandle = {
	i18n: ["team", "forms"],
	breadcrumb: () => ({
		imgPath: navIconUrl("t"),
		href: NEW_TEAM_PAGE,
		type: "IMAGE",
	}),
};

export default function NewTeamPage() {
	const { t } = useTranslation(["team"]);
	const data = createMemo(() => queries.newTeam());

	useMetaTags(() => ({ title: "New team" }));

	return (
		<Main class="stack lg half-width">
			<Show
				when={data().canAddNewTeam}
				fallback={
					<Alert variation="WARNING">
						You can't add another team (max 2 for non-supporters and 5 for
						supporters).
					</Alert>
				}
			>
				<SendouForm
					schema={createTeamSchema}
					mutation={mutations.createTeam}
					title={t("team:newTeam.header")}
				>
					{({ FormField }) => <FormField name="name" />}
				</SendouForm>
			</Show>
		</Main>
	);
}
