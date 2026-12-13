import clsx from "clsx";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { type MetaFunction, useLoaderData } from "react-router";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton } from "~/components/elements/Button";
import { containerClassName } from "~/components/Main";
import { useTournament } from "~/features/tournament/tournament-context";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskInbox } from "../components/HelpdeskInbox";
import { HelpdeskPostList } from "../components/HelpdeskPostList";
import { HelpdeskToRequestCard } from "../components/HelpdeskToRequestCard";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import { tournamentHelpdeskInboxChannel } from "../helpdesk-constants";
import { tournamentHelpdeskNewPage } from "../helpdesk-urls";
import { loader } from "../loaders/to.$id.helpdesk.server";
import styles from "./to.$id.helpdesk.module.css";

export { loader };

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPage() {
	const data = useLoaderData<typeof loader>();

	return data.type === "INBOX" ? (
		<OrganizerInbox data={data} />
	) : (
		<RequesterPosts data={data} />
	);
}

function OrganizerInbox({
	data,
}: {
	data: Extract<
		ReturnType<typeof useLoaderData<typeof loader>>,
		{ type: "INBOX" }
	>;
}) {
	const tournament = useTournament();

	return (
		<HelpdeskInbox
			inbox={data.inbox}
			categories={TournamentHelpdesk.categoriesOf()}
			channel={tournamentHelpdeskInboxChannel(tournament.ctx.id)}
			pinned={data.toRequests.map((request) => ({
				key: `to-request-${request.id}`,
				card: <HelpdeskToRequestCard request={request} />,
			}))}
		/>
	);
}

function RequesterPosts({
	data,
}: {
	data: Extract<
		ReturnType<typeof useLoaderData<typeof loader>>,
		{ type: "REQUESTER" }
	>;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const tournament = useTournament();

	return (
		<div className={clsx("stack lg", containerClassName("normal"))}>
			<div className={styles.header}>
				<h2 className={styles.title}>{t("helpdesk:title")}</h2>
				{data.canPost ? (
					<LinkButton
						to={tournamentHelpdeskNewPage(tournament.ctx.id)}
						icon={<Plus />}
						size="small"
						testId="helpdesk-new-request-link"
					>
						{t("helpdesk:newRequest")}
					</LinkButton>
				) : null}
			</div>
			{data.posts.length === 0 ? (
				<EmptyState>{t("helpdesk:tournament.listEmpty")}</EmptyState>
			) : null}
			<HelpdeskPostList posts={data.posts} />
		</div>
	);
}
