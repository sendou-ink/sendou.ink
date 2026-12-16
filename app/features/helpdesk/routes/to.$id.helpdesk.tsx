import { For, Match, Switch } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton } from "~/components/elements/Button";
import { Plus } from "~/components/icons/lucide";
import { containerClassName } from "~/components/Main";
import { useTournament } from "~/features/tournament/tournament-context";
import { useLoaderData } from "~/glue/matches";
import { useTranslation } from "~/modules/i18n/useTranslation";
import type { MetaFunction } from "~/utils/http";
import { metaTags } from "~/utils/remix";
import type { SendouRouteHandle } from "~/utils/remix.server";
import { HelpdeskInbox } from "../components/HelpdeskInbox";
import { HelpdeskPostList } from "../components/HelpdeskPostList";
import { HelpdeskToRequestCard } from "../components/HelpdeskToRequestCard";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import { tournamentHelpdeskInboxChannel } from "../helpdesk-constants";
import { tournamentHelpdeskNewPage } from "../helpdesk-urls";
import type { loader } from "../loaders/to.$id.helpdesk.server";
import styles from "./to.$id.helpdesk.module.css";

type TournamentHelpdeskData = ReturnType<typeof useLoaderData<typeof loader>>;

export const meta: MetaFunction = (args) => {
	return metaTags({ title: "Helpdesk", location: args.location });
};

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPage() {
	const data = useLoaderData<typeof loader>();

	return (
		<Switch>
			<Match when={data.type === "INBOX" ? data : null}>
				{(inboxData) => <OrganizerInbox data={inboxData()} />}
			</Match>
			<Match when={data.type === "REQUESTER" ? data : null}>
				{(requesterData) => <RequesterPosts data={requesterData()} />}
			</Match>
		</Switch>
	);
}

function OrganizerInbox(props: {
	data: Extract<TournamentHelpdeskData, { type: "INBOX" }>;
}) {
	const tournament = useTournament();

	return (
		<HelpdeskInbox
			inbox={props.data.inbox}
			categories={TournamentHelpdesk.categoriesOf()}
			channel={tournamentHelpdeskInboxChannel(tournament().ctx.id)}
			pinnedCount={props.data.toRequests.length}
			pinned={
				<For each={props.data.toRequests} keyed={(request) => request.id}>
					{(request) => (
						<li>
							<HelpdeskToRequestCard request={request()} />
						</li>
					)}
				</For>
			}
		/>
	);
}

function RequesterPosts(props: {
	data: Extract<TournamentHelpdeskData, { type: "REQUESTER" }>;
}) {
	const { t } = useTranslation(["helpdesk"]);
	const tournament = useTournament();

	return (
		<div class={["stack lg", containerClassName("normal")]}>
			<div class={styles.header}>
				<h2 class={styles.title}>{t("helpdesk:title")}</h2>
				{props.data.canPost ? (
					<LinkButton
						to={tournamentHelpdeskNewPage(tournament().ctx.id)}
						icon={<Plus />}
						size="small"
						testId="helpdesk-new-request-link"
					>
						{t("helpdesk:newRequest")}
					</LinkButton>
				) : null}
			</div>
			{props.data.posts.length === 0 ? (
				<EmptyState>{t("helpdesk:tournament.listEmpty")}</EmptyState>
			) : null}
			<HelpdeskPostList posts={props.data.posts} />
		</div>
	);
}
