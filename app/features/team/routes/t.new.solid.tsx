// twin-of: t.new.tsx@bf21cefbf655

import { Show } from "solid-js";
import { Alert } from "~/components/Alert";
import { Main } from "~/components/Main";
import { SendouForm } from "~/form";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { NEW_TEAM_PAGE, navIconUrl } from "~/utils/urls";
import type { loader } from "../loaders/t.new.server";
import { createTeamSchema } from "../team-schemas";

export const meta: MetaFunction = (args) => {
	return metaTags({
		title: "New team",
		location: args.location,
	});
};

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
	const data = useLoaderData<typeof loader>();

	return (
		<Main class="stack lg half-width">
			<Show
				when={data.canAddNewTeam}
				fallback={
					<Alert variation="WARNING">
						You can't add another team (max 2 for non-supporters and 5 for
						supporters).
					</Alert>
				}
			>
				<SendouForm schema={createTeamSchema} title={t("team:newTeam.header")}>
					{({ FormField }) => <FormField name="name" />}
				</SendouForm>
			</Show>
		</Main>
	);
}
