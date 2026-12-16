import { BackLink } from "~/components/BackLink";
import { containerClassName } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useTournament } from "~/features/tournament/tournament-context";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import { tournamentHelpdeskPage } from "../helpdesk-urls";
import type { loader } from "../loaders/to.$id.helpdesk.$hid.server";

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk request", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPostPage() {
	const { t } = useTranslation(["helpdesk"]);
	const data = useLoaderData<typeof loader>();
	const tournament = useTournament();

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={tournamentHelpdeskPage(tournament().ctx.id)} />}
			/>
			<HelpdeskPostDetail detail={data} />
		</div>
	);
}
