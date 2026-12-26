import type { RouteProps } from "@solidjs/router";
import { defineFileRoute } from "@solidjs/router/fs";
import { For, Match, Switch } from "solid-js";
import { EmptyState } from "~/components/EmptyState";
import { LinkButton } from "~/components/elements/Button";
import { Plus } from "~/components/icons/lucide";
import { containerClassName } from "~/components/Main";
import { createLiveData, useLiveQueries } from "~/features/chat/chat-hooks";
import { useEventsTopic } from "~/features/events/events-hooks";
import { useTournament } from "~/features/tournament/tournament-context";
import { useMetaTags } from "~/hooks/useMetaTags";
import { useTranslation } from "~/modules/i18n/useTranslation";
import { useLocationSearchParams } from "~/modules/search-params/hooks";
import type { SendouRouteHandle } from "~/utils/route-handle";
import type { TournamentHelpdeskData } from "../api/tournament-helpdesk-queries";
import * as queries from "../api/tournament-helpdesk-queries";
import { HelpdeskInbox } from "../components/HelpdeskInbox";
import { HelpdeskPostList } from "../components/HelpdeskPostList";
import { HelpdeskToRequestCard } from "../components/HelpdeskToRequestCard";
import * as TournamentHelpdesk from "../core/TournamentHelpdesk";
import { tournamentHelpdeskInboxChannel } from "../helpdesk-constants";
import { helpdeskInboxSearchParams } from "../helpdesk-search-params";
import { tournamentHelpdeskNewPage } from "../helpdesk-urls";
import styles from "./to.$id.helpdesk.module.css";

export const route = defineFileRoute("/to/:id/helpdesk", {
	preload: ({ params, location }) => {
		void queries.tournamentHelpdeskInbox(
			params.id,
			helpdeskInboxSearchParams.parse(new URLSearchParams(location.search)),
		);
	},
	info: {
		chatRooms: (params, location) =>
			queries.tournamentHelpdeskChatRooms(
				params.id,
				helpdeskInboxSearchParams.parse(new URLSearchParams(location.search))
					.post,
			),
	},
});

export const handle: SendouRouteHandle = {
	i18n: ["helpdesk"],
};

export default function TournamentHelpdeskPage(
	props: RouteProps<"/to/:id/helpdesk">,
) {
	useMetaTags(() => ({ title: "Helpdesk" }));
	const inboxParams = useLocationSearchParams(helpdeskInboxSearchParams);
	const data = createLiveData(queries.tournamentHelpdeskInbox, () => [
		props.params.id,
		inboxParams(),
	]);
	useLiveQueries([
		queries.tournamentHelpdeskInbox.key,
		queries.tournamentHelpdeskChatRooms.key,
	]);

	const inbox = () => {
		const shown = data();
		return shown.type === "INBOX" ? shown : null;
	};
	const requesterPosts = () => {
		const shown = data();
		return shown.type === "REQUESTER" ? shown : null;
	};

	return (
		<Switch>
			<Match when={inbox()}>
				{(inboxData) => <OrganizerInbox data={inboxData()} />}
			</Match>
			<Match when={requesterPosts()}>
				{(requesterData) => <RequesterPosts data={requesterData()} />}
			</Match>
		</Switch>
	);
}

function OrganizerInbox(props: {
	data: Extract<TournamentHelpdeskData, { type: "INBOX" }>;
}) {
	const tournament = useTournament();
	useEventsTopic(() => tournamentHelpdeskInboxChannel(tournament().ctx.id));

	return (
		<HelpdeskInbox
			inbox={props.data.inbox}
			categories={TournamentHelpdesk.categoriesOf()}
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
