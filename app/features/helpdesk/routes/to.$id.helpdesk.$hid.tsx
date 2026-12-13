import clsx from "clsx";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { BackLink } from "~/components/BackLink";
import { containerClassName } from "~/components/Main";
import { PageHeader } from "~/components/PageHeader";
import { useTournament } from "~/features/tournament/tournament-context";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskPostDetail } from "../components/HelpdeskPostDetail";
import { tournamentHelpdeskPage } from "../helpdesk-urls";
import { loader } from "../loaders/to.$id.helpdesk.$hid.server";

export { loader };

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
		<div className={clsx("stack lg", containerClassName("normal"))}>
			<PageHeader
				title={t("helpdesk:title")}
				back={<BackLink to={tournamentHelpdeskPage(tournament.ctx.id)} />}
			/>
			<HelpdeskPostDetail detail={data} />
		</div>
	);
}
